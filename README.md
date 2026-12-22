# Swiss Snow

Will it snow at your altitude? A forecast for the next 24 hours for any place in Switzerland: yes or no, how much, and where the snow line runs. Live at <https://snow.burn.codes>.

## How it decides

1. The place comes from the official place directory of swisstopo, with OpenStreetMap (Nominatim) as fallback; its height from swisstopo's terrain model.
2. Open-Meteo (ICON models) gives the values at the ground and at ten heights above it.
3. For every hour the air above your altitude is checked with wet-bulb temperatures: how much warm air a flake falls through, and whether it freezes again below (Bourgouin's method). That gives snow, wet snow, sleet, rain, freezing rain or ice pellets.
4. The snow line is the height where the same rule turns from snow to sleet, so the two never contradict each other.

## Run it

```sh
cd backend
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
python app.py            # http://127.0.0.1:5001
python -m pytest

cd frontend
npm install
npm run dev              # http://localhost:5173, talks to the backend above
npm run lint && npm run build
```

`VITE_API_BASE_URL` overrides which backend the frontend uses. Without it, builds use the live one.

## API

- `POST /api/predict` with `{"location": "Pilatus", "elevation": 2100}`; `elevation` is optional, `lat` and `lon` pin down one of several places with the same name.
- `GET /api/places?q=pila` suggests places.

## Deploy

- Backend: Vercel, folder `backend`. Deploy it before the frontend.
- Frontend: `./deploy.sh` builds it and uploads it to the web host.
