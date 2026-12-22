import math
from datetime import datetime
from zoneinfo import ZoneInfo

from flask import Flask, jsonify, request
from flask_cors import CORS

from geo import get_elevation, get_location_data, suggest_places
from snow_engine import SnowPredictor
from weather import PRESSURE_LEVELS, get_weather_forecast

app = Flask(__name__)
CORS(app, resources={r"/api/*": {"origins": "*"}})

ZURICH = ZoneInfo("Europe/Zurich")
HOURS = 25  # now and the 24 hours after it
ICONS = {"Snow": "❄️", "Wet Snow": "🌨️", "Mix": "🌨️", "Ice Pellets": "🧊", "Freezing Rain": "⚠️", "Rain": "💧"}


def parse_elevation(value):
    """The altitude someone typed, or None if there is none. Raises ValueError if it makes no sense."""
    if value is None or str(value).strip() in ("", "null"):
        return None
    elevation = float(value)
    if not math.isfinite(elevation) or not 0 <= elevation <= 4900:
        raise ValueError
    return elevation


def build_profile(hourly, i, ground):
    """
    The air above a place at one hour, from bottom to top: the values at the ground, and the pressure
    levels above (and, for altitudes below this place, underneath) it.
    """
    surface_pressure = hourly["surface_pressure"][i]
    surface = {"z": ground, "temp": hourly["temperature_2m"][i], "rh": hourly["relative_humidity_2m"][i],
               "pressure": surface_pressure if surface_pressure is not None else 1013.25 * math.exp(-ground / 8000), "type": "SFC"}
    if surface["temp"] is None or surface["rh"] is None:
        return None

    points = [surface]
    for level in PRESSURE_LEVELS:
        z = hourly[f"geopotential_height_{level}hPa"][i]
        temp = hourly[f"temperature_{level}hPa"][i]
        rh = hourly[f"relative_humidity_{level}hPa"][i]
        # A level right at the ground repeats the ground's own values.
        if z is None or temp is None or rh is None or abs(z - ground) < 20:
            continue
        points.append({"z": z, "temp": temp, "rh": rh, "pressure": level, "type": f"{level}hPa"})
    return sorted(points, key=lambda p: p["z"])


def build_hour(hourly, i, ground, elevation, today):
    profile = build_profile(hourly, i, ground)
    if not profile or len(profile) < 2:
        return None

    time = datetime.fromisoformat(hourly["time"][i])
    temp = SnowPredictor.interpolate(profile, elevation)
    humidity = min(100, max(0, SnowPredictor.interpolate(profile, elevation, "rh")))
    pressure = SnowPredictor.interpolate(profile, elevation, "pressure")
    wet_bulb = SnowPredictor.calculate_wet_bulb(temp, humidity, pressure)

    freezing_level = max(0, SnowPredictor.calculate_freezing_level(profile, elevation))
    wet_bulb_profile = SnowPredictor.with_wet_bulb(profile)
    snow_line = SnowPredictor.calculate_snow_line(wet_bulb_profile)
    falling = SnowPredictor.determine_precip_type(temp, elevation, wet_bulb_profile)

    precip = max(0, hourly["precipitation"][i] or 0)
    clouds = hourly["cloud_cover"][i] or 0
    is_day = bool(hourly["is_day"][i])
    kind, icon = falling["type"], ICONS[falling["type"]]
    if precip == 0:
        if clouds > 75:
            kind, icon = "Cloudy", "☁️"
        elif clouds > 25:
            kind, icon = "Partly Cloudy", "⛅"
        else:
            kind, icon = "Clear", "☀️" if is_day else "🌙"

    # For the chart: the measured points around this altitude, and the altitude itself.
    chart = [p for p in profile if abs(p["z"] - elevation) > 5] + [{"z": elevation, "temp": temp, "type": "SFC"}]
    chart = [{"z": round(p["z"]), "temp": round(p["temp"], 1), "z_rel": round(p["z"] - elevation), "type": p["type"]}
             for p in sorted(chart, key=lambda p: p["z"]) if -2500 <= p["z"] - elevation <= 4000]

    return {
        "iso": hourly["time"][i],
        "time": time.strftime("%H:%M"),
        "day": "Today" if time.date() == today else "Tomorrow",
        "is_day": is_day,
        "temp": round(temp, 1),
        "humidity": round(humidity),
        "wet_bulb": round(wet_bulb, 1),
        "precip": round(precip, 1),
        "clouds": round(clouds),
        "fl": round(freezing_level),
        "snow_line": snow_line,
        "icon": icon,
        "type": kind,
        "falling": falling["type"],
        "areas": falling["areas"],
        "viz": {"profile": chart, "elevation": round(elevation), "sfg": snow_line},
    }


@app.get("/api/places")
def places_api():
    query = request.args.get("q", "").strip()[:80]
    response = jsonify(suggest_places(query) if len(query) >= 2 else [])
    response.headers["Cache-Control"] = "public, max-age=86400"
    return response


@app.post("/api/predict")
def predict_api():
    data = request.get_json(silent=True)
    query = str(data.get("location") or "").strip()[:120] if isinstance(data, dict) else ""
    if not query:
        return jsonify({"error": "Please enter a place."}), 400

    try:
        wanted = parse_elevation(data.get("elevation"))
    except (TypeError, ValueError):
        return jsonify({"error": "The altitude has to be between 0 and 4900 metres."}), 400

    # A place chosen from the list comes with its position, so the right one of several is used.
    try:
        lat, lon = float(data["lat"]), float(data["lon"])
        in_reach = 45.7 <= lat <= 47.9 and 5.8 <= lon <= 10.6
    except (KeyError, TypeError, ValueError):
        in_reach = False
    location = {"name": query, "display_name": query, "lat": lat, "lon": lon} if in_reach else get_location_data(query)
    if not location:
        return jsonify({"error": f"No place called “{query}” found in Switzerland."}), 404

    ground = get_elevation(location["lat"], location["lon"])
    forecast = get_weather_forecast(location["lat"], location["lon"], ground)
    if not forecast or not forecast.get("hourly", {}).get("time"):
        return jsonify({"error": "The weather data is not available right now. Please try again in a moment."}), 502
    if ground is None:
        ground = forecast.get("elevation") or 0
    elevation = wanted if wanted is not None else ground

    hourly = forecast["hourly"]
    now = datetime.now(ZURICH)
    this_hour = now.strftime("%Y-%m-%dT%H:00")
    start = next((i for i, time in enumerate(hourly["time"]) if time >= this_hour), 0)
    hours = [build_hour(hourly, i, ground, elevation, now.date())
             for i in range(start, min(start + HOURS, len(hourly["time"])))]
    hours = [hour for hour in hours if hour]
    if not hours:
        return jsonify({"error": "The weather data is not available right now. Please try again in a moment."}), 502

    return jsonify({
        "location": location,
        "ground": round(ground),
        "elevation": round(elevation),
        "hourly_data": hours,
    })


if __name__ == "__main__":
    app.run(debug=True, port=5001)
