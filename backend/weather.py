import logging

import requests

TIMEOUT = 12
URL = "https://api.open-meteo.com/v1/forecast"

# The heights (as air pressure) for which the ICON models publish temperature and humidity.
PRESSURE_LEVELS = [1000, 975, 950, 925, 900, 850, 800, 700, 600, 500]


def get_weather_forecast(lat, lon, elevation=None):
    """
    Hourly forecast for two days from Open-Meteo (ICON models), or None.
    With an elevation, the values near the ground are adjusted to it.
    """
    hourly = ["temperature_2m", "relative_humidity_2m", "precipitation", "cloud_cover", "is_day", "surface_pressure"]
    for name in ("temperature", "relative_humidity", "geopotential_height"):
        hourly += [f"{name}_{level}hPa" for level in PRESSURE_LEVELS]

    params = {
        "latitude": lat,
        "longitude": lon,
        "hourly": ",".join(hourly),
        "timezone": "Europe/Zurich",
        "forecast_days": 2,
        "models": "icon_seamless",
    }
    if elevation is not None:
        params["elevation"] = round(elevation)

    try:
        response = requests.get(URL, params=params, timeout=TIMEOUT)
        response.raise_for_status()
        return response.json()
    except (requests.RequestException, ValueError) as error:
        logging.warning("Forecast not available: %s", error)
        return None
