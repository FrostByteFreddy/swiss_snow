"""Run with: python -m pytest"""
import math
from datetime import timedelta

import pytest

import app as api
import geo
from snow_engine import SnowPredictor as S


def air(ground_temp, rh=90, ground=400, lapse=0.0065, top=5400):
    """Air that gets steadily colder with height."""
    return [{"z": z, "temp": ground_temp - (z - ground) * lapse, "rh": rh, "pressure": 1013.25 * math.exp(-z / 8000), "type": "x"}
            for z in range(ground, top, 250)]


def falls(profile, elevation):
    return S.determine_precip_type(S.interpolate(profile, elevation), elevation, S.with_wet_bulb(profile))["type"]


def test_wet_bulb_known_values():
    assert S.calculate_wet_bulb(20, 50) == pytest.approx(13.7, abs=0.3)
    assert S.calculate_wet_bulb(5, 100) == 5
    assert S.calculate_wet_bulb(3, 40, 800) < 0


def test_cold_is_snow_and_warm_is_rain():
    assert falls(air(-2), 400) == "Snow"
    assert falls(air(12), 400) == "Rain"


def test_dry_air_lets_snow_survive_where_moist_air_melts_it():
    assert falls(air(3, rh=100), 400) == "Rain"
    assert falls(air(3, rh=45), 400) == "Wet Snow"


@pytest.mark.parametrize("ground_temp", [2, 6, 10])
@pytest.mark.parametrize("rh", [50, 75, 100])
def test_snow_line_agrees_with_what_falls(ground_temp, rh):
    profile = air(ground_temp, rh)
    line = S.calculate_snow_line(S.with_wet_bulb(profile))
    assert falls(profile, line + 30) in ("Snow", "Wet Snow")
    if line > profile[0]["z"] + 50:
        assert falls(profile, line - 60) in ("Mix", "Rain")


def test_snow_line_is_a_few_hundred_metres_below_the_freezing_level_in_moist_air():
    profile = air(8, rh=98)
    gap = S.calculate_freezing_level(profile, 400) - S.calculate_snow_line(S.with_wet_bulb(profile))
    assert 120 < gap < 350


def test_warm_layer_over_frozen_ground():
    def layered(cold_depth, cold):
        return [{"z": 400, "temp": cold, "rh": 98, "pressure": 960, "type": "x"},
                {"z": 400 + cold_depth, "temp": cold, "rh": 98, "pressure": 920, "type": "x"},
                {"z": 600 + cold_depth, "temp": 4, "rh": 98, "pressure": 900, "type": "x"},
                {"z": 1500 + cold_depth, "temp": 1, "rh": 98, "pressure": 800, "type": "x"},
                {"z": 5000, "temp": -22, "rh": 90, "pressure": 540, "type": "x"}]
    assert falls(layered(40, -1), 400) == "Freezing Rain"
    assert falls(layered(500, -6), 400) == "Ice Pellets"


def test_interpolation_is_continuous_and_extrapolates():
    profile = air(5)
    assert S.interpolate(profile, 400) == 5
    assert S.interpolate(profile, 525) == pytest.approx(5 - 125 * 0.0065)
    assert S.interpolate(profile, 0) == pytest.approx(5 + 400 * 0.0065)


def result(label, origin="gazetteer"):
    return {"attrs": {"label": label, "origin": origin, "lat": 47, "lon": 8}}


def test_the_mountain_wins_over_field_names_and_cable_cars():
    places = [geo._parse(result(label)) for label in (
        "<i>Übrige Bahnen</i> <b>Pilatus Kulm</b> (NW) - Hergiswil (NW)",
        "<i>Flurname swisstopo</i> <b>Pilatus</b> (ZH) - Stallikon",
        "<i>Massiv</i> <b>Pilatus</b> (OW,NW,LU) - Hergiswil (NW),Alpnach,Schwarzenberg")]
    best = max(places, key=lambda place: geo._score(place, "pilatus"))
    assert (best["kind"], best["region"]) == ("Massif", "OW, NW, LU")


def test_spelling_and_near_misses():
    place = geo._parse(result("<i>Gipfel</i> <b>Säntis</b> (AI) - Schwende"))
    assert geo._score(place, "saentis") == geo._score(place, "Säntis") > 150
    assert geo._score(place, "xqzzy") == 0


def test_municipality_label():
    place = geo._parse(result("<b>Davos (GR)</b>", "gg25"))
    assert (place["name"], place["kind"], place["region"]) == ("Davos", "Municipality", "GR")


def test_map_coordinates():
    east, north = geo.to_lv95(46.951083, 7.438632)  # Bern, the origin of the Swiss grid
    assert (east, north) == (pytest.approx(2600000, abs=2), pytest.approx(1200000, abs=2))


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(api, "get_location_data", lambda q: None if q == "Nowhere" else {"name": q, "display_name": q, "lat": 47, "lon": 8})
    monkeypatch.setattr(api, "get_elevation", lambda lat, lon: 1000.0)

    def forecast(lat, lon, elevation=None):
        today = api.datetime.now(api.ZURICH).date()
        times = [f"{day}T{hour:02d}:00" for day in (today, today + timedelta(days=1)) for hour in range(24)]
        n = len(times)
        hourly = {"time": times, "temperature_2m": [1.234] * n, "relative_humidity_2m": [89.8587662] * n, "precipitation": [1.5] * n,
                  "cloud_cover": [100] * n, "is_day": [1] * n, "surface_pressure": [900.0] * n}
        for i, level in enumerate(api.PRESSURE_LEVELS):
            z = 150 + i * 600
            missing = level == 975
            hourly[f"geopotential_height_{level}hPa"] = [z] * n
            hourly[f"temperature_{level}hPa"] = [None if missing else 7.5 - z * 0.0063] * n
            hourly[f"relative_humidity_{level}hPa"] = [90] * n
        return {"elevation": 990, "hourly": hourly}
    monkeypatch.setattr(api, "get_weather_forecast", forecast)
    return api.app.test_client()


def test_forecast(client):
    data = client.post("/api/predict", json={"location": "Testberg"}).get_json()
    assert data["elevation"] == 1000
    hour = data["hourly_data"][0]
    assert hour["humidity"] == 90 and hour["temp"] == 1.2
    # Typing the altitude of the place gives the same answer as leaving it empty.
    assert client.post("/api/predict", json={"location": "Testberg", "elevation": "1000"}).get_json()["hourly_data"] == data["hourly_data"]


@pytest.mark.parametrize("body, status", [
    ({}, 400), ([], 400), ({"location": "  "}, 400), ({"location": "Nowhere"}, 404),
    ({"location": "A", "elevation": "high"}, 400), ({"location": "A", "elevation": "nan"}, 400), ({"location": "A", "elevation": 9000}, 400),
    ({"location": "A", "elevation": "null"}, 200), ({"location": "A", "elevation": None}, 200),
])
def test_input(client, body, status):
    response = client.post("/api/predict", json=body)
    assert response.status_code == status
    if status != 200:
        assert response.get_json()["error"]
