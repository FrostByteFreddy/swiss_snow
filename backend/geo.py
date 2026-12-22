"""
Finds places in Switzerland.

The official place directory of swisstopo comes first: it knows every summit, pass and village and
says which is which. OpenStreetMap (Nominatim) is the fallback for anything it does not know.
"""
import logging
import re
import unicodedata

import requests

TIMEOUT = 8
HEADERS = {"User-Agent": "SwissSnowPredictor/1.1 (https://snow.burn.codes)"}

SWISSTOPO_SEARCH = "https://api3.geo.admin.ch/rest/services/ech/SearchServer"
SWISSTOPO_HEIGHT = "https://api3.geo.admin.ch/rest/services/height"
NOMINATIM = "https://nominatim.openstreetmap.org/search"

# What someone asking about snow most likely means, by the directory's own kind of place:
# (English name, weight). Everything else (cable cars, field names, buildings) ranks low.
KINDS = {
    "Hauptgipfel": ("Summit", 90),
    "Alpiner Gipfel": ("Summit", 90),
    "Gipfel": ("Summit", 90),
    "Haupthuegel": ("Hill", 86),
    "Huegel": ("Hill", 86),
    "Massiv": ("Massif", 84),
    "Grat": ("Ridge", 60),
    "Pass": ("Pass", 85),
    "Strassenpass": ("Pass", 85),
    "Ort": ("Village", 80),
    "Ortsteil": ("District", 60),
    "Quartier": ("District", 60),
    "Aussichtspunkt": ("Viewpoint", 55),
    "Gletscher": ("Glacier", 55),
    "Tal": ("Valley", 50),
    "Haupttal": ("Valley", 50),
    "See": ("Lake", 45),
}
OTHER = ("Place", 10)

_COORDINATES = re.compile(r"^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,2}(?:\.\d+)?)\s*$")


def _strip(html):
    return re.sub(r"<[^>]+>", "", html).strip()


def _parse(result):
    """One entry of the place directory as {name, kind, region, lat, lon, weight}."""
    attrs = result["attrs"]
    label = attrs.get("label", "")
    origin = attrs.get("origin")
    bold = re.search(r"<b>(.*?)</b>", label)
    name = _strip(bold.group(1)) if bold else _strip(label)

    if origin == "gg25":
        match = re.match(r"^(.*?)\s*\((\w\w)\)$", name)
        kind, weight, region = "Municipality", 91, match.group(2) if match else ""
        name = match.group(1) if match else name
    elif origin == "zipcode":
        kind, weight, region = "Postcode", 95, ""
    else:
        label_kind = re.search(r"<i>(.*?)</i>", label)
        kind, weight = KINDS.get(label_kind.group(1) if label_kind else "", OTHER)
        rest = _strip(label.split("</b>")[-1])
        canton = re.match(r"^\(([^)]*)\)", rest)
        cantons = canton.group(1).replace(",", ", ") if canton else ""
        municipality = rest.split(" - ")[-1].split(",")[0].split("(")[0].strip() if " - " in rest else ""
        # Something that lies in several cantons is described by those, not by one of its villages.
        parts = [cantons] if "," in cantons else [municipality if municipality != name else "", cantons]
        region = ", ".join(part for part in parts if part)
        name = name.split("|")[0].strip()

    return {"name": name, "kind": kind, "region": region,
            "lat": float(attrs["lat"]), "lon": float(attrs["lon"]), "weight": weight}


def fold(text):
    """For comparing: no capitals or accents, and "Saentis" is the same as "Säntis"."""
    text = unicodedata.normalize("NFKD", text.casefold())
    text = "".join(char for char in text if not unicodedata.combining(char))
    return re.sub(r"([aou])e", r"\1", text)


def _score(place, query):
    """How well a place fits what was typed; 0 if it does not (the directory also returns near misses)."""
    name, wanted = fold(place["name"]), fold(query)
    everything = f"{name} {fold(place['region'])}"
    if name == wanted:
        match = 100
    elif name.startswith(wanted) or place["kind"] == "Postcode":
        match = 45
    elif all(word in everything for word in re.findall(r"\w+", wanted)):
        match = 30
    else:
        return 0
    return match + place["weight"]


def _swisstopo(query, limit=50):
    response = requests.get(SWISSTOPO_SEARCH, headers=HEADERS, timeout=TIMEOUT, params={
        "searchText": query, "type": "locations", "origins": "gazetteer,gg25,zipcode",
        "limit": limit, "sr": 2056,
    })
    response.raise_for_status()
    places = [_parse(result) for result in response.json().get("results", [])]
    places = [place for place in places if _score(place, query)]
    # The directory's own order decides between equals.
    return sorted(places, key=lambda place: -_score(place, query))


def _short_name(place):
    parts = [part.strip() for part in place["display_name"].split(",")]
    # An address starts with its house number: "1, Bahnhofstrasse, …"
    return f"{parts[1]} {parts[0]}" if parts[0][:1].isdigit() and len(parts) > 1 else parts[0]


def _nominatim(query):
    response = requests.get(NOMINATIM, headers=HEADERS, timeout=TIMEOUT, params={
        "q": query, "format": "json", "limit": 1, "countrycodes": "ch",
    })
    response.raise_for_status()
    return [{
        "name": _short_name(place),
        "kind": "Place", "region": "", "lat": float(place["lat"]), "lon": float(place["lon"]), "weight": 0,
    } for place in response.json()]


def _village(place):
    try:
        found = _nominatim(f"{place['name']}, {place['region']}")
    except (requests.RequestException, ValueError, KeyError):
        found = []
    return {"lat": found[0]["lat"], "lon": found[0]["lon"]} if found else {}


def suggest_places(query, limit=6):
    """Places to choose from while someone types, best first, each name and region only once."""
    try:
        places = _swisstopo(query)
    except (requests.RequestException, ValueError, KeyError) as error:
        logging.warning("Place directory not reachable: %s", error)
        return []
    seen, result = set(), []
    for place in places:
        key = (place["name"], place["kind"], place["region"])
        if key in seen:
            continue
        seen.add(key)
        result.append({field: place[field] for field in ("name", "kind", "region", "lat", "lon")})
    return result[:limit]


def get_location_data(query):
    """The place that is most likely meant, or None. Also accepts coordinates ("46.98, 8.25")."""
    coordinates = _COORDINATES.match(query)
    if coordinates:
        lat, lon = float(coordinates.group(1)), float(coordinates.group(2))
        if 45.7 <= lat <= 47.9 and 5.8 <= lon <= 10.6:
            return {"name": f"{lat}, {lon}", "display_name": f"{lat} / {lon}", "lat": lat, "lon": lon}
        return None

    for source in (_swisstopo, _nominatim):
        try:
            places = source(query)
        except (requests.RequestException, ValueError, KeyError) as error:
            logging.warning("Place search failed: %s", error)
            continue
        if places:
            place = places[0]
            if place["kind"] == "Municipality":
                # Its point is the middle of its area, often on a mountainside: take the village itself.
                place = {**place, **_village(place)}
            return {
                "name": place["name"],
                "display_name": ", ".join(part for part in (place["name"], place["region"]) if part),
                "lat": place["lat"], "lon": place["lon"],
            }
    return None


def to_lv95(lat, lon):
    """Swiss map coordinates (swisstopo's approximation, accurate to about a metre)."""
    p = (lat * 3600 - 169028.66) / 10000
    l = (lon * 3600 - 26782.5) / 10000
    east = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p ** 2 - 44.54 * l ** 3
    north = 1200147.07 + 308807.95 * p + 3745.25 * l ** 2 + 76.63 * p ** 2 - 194.56 * l ** 2 * p + 119.79 * p ** 3
    return east, north


def get_elevation(lat, lon):
    """Height of the ground in metres from swisstopo's terrain model, or None."""
    east, north = to_lv95(lat, lon)
    try:
        response = requests.get(SWISSTOPO_HEIGHT, headers=HEADERS, timeout=TIMEOUT,
                                params={"easting": round(east, 1), "northing": round(north, 1)})
        response.raise_for_status()
        return float(response.json()["height"])
    except (requests.RequestException, ValueError, KeyError, TypeError) as error:
        logging.warning("Height not available: %s", error)
        return None
