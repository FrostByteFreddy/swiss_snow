import math

class SnowPredictor:
    @staticmethod
    def calculate_wet_bulb(temp_air: float, relative_humidity: float, pressure: float = 1013.25) -> float:
        """
        Calculates Wet-Bulb Temperature (Tw) using a high-precision iterative 
        psychrometric method. More accurate than Stull, especially near 0°C.
        
        Args:
            temp_air (float): Air temperature in Celsius.
            relative_humidity (float): Relative humidity in %.
            pressure (float): Surface pressure in hPa.
            
        Returns:
            float: Wet-bulb temperature in Celsius.
        """
        if relative_humidity >= 99.9:
            return temp_air
            
        # Saturation vapor pressure at dry bulb (Bolton 1980)
        es = 6.112 * math.exp(17.67 * temp_air / (temp_air + 243.5))
        e = es * (relative_humidity / 100.0)
        
        # Iteratively solve the psychrometric equation:
        # e = es(Tw) - A * P * (T - Tw)
        # using the Newton-Raphson method.
        # A is the psychrometric constant (standard: 0.000661 K^-1)
        A = 0.000661
        tw = temp_air
        
        for _ in range(10):
            es_tw = 6.112 * math.exp(17.67 * tw / (tw + 243.5))
            des_dtw = es_tw * 17.67 * 243.5 / (tw + 243.5)**2
            
            f = es_tw - A * pressure * (temp_air - tw) - e
            df = des_dtw + A * pressure
            
            tw_new = tw - f / df
            if abs(tw_new - tw) < 0.001:
                return tw_new
            tw = tw_new
            
        return tw

    @staticmethod
    def calculate_freezing_level(profile: list, surface_elevation: float) -> float:
        """
        Calculates the 0°C level (isotherm) by interpolating the atmospheric profile.
        Finds the HIGHEST crossing point (important for inversion handling).
        """
        if not profile or len(profile) < 2:
            return surface_elevation
            
        # Search from TOP down to find the highest crossing
        reversed_profile = profile[::-1]
        for i in range(len(reversed_profile) - 1):
            p_top = reversed_profile[i]
            p_bot = reversed_profile[i+1]
            
            # Crossing 0C
            if (p_top['temp'] <= 0 and p_bot['temp'] >= 0) or (p_top['temp'] >= 0 and p_bot['temp'] <= 0):
                if p_top['temp'] == p_bot['temp']:
                    return p_top['z']
                # Linear interpolation: z = z1 + (target - t1) * (z2 - z1) / (t2 - t1)
                fraction = (-p_top['temp']) / (p_bot['temp'] - p_top['temp'])
                return round(p_top['z'] + fraction * (p_bot['z'] - p_top['z']))
                
        # Handle cases with NO crossing (entirely cold or entirely warm)
        
        # 1. Entirely Cold: Extrapolate downward from surface
        # Uses a standard lapse rate (-6.5C / km) to find a representative FL below surface
        if all(p['temp'] <= 0 for p in profile):
             surf = profile[0]
             if surf['temp'] == 0: return surf['z']
             # z = z_surf - (temp_surf / lapse_rate)
             # lapse_rate = -0.0065 C/m
             return round(surf['z'] - (surf['temp'] / -0.0065))
             
        # 2. Entirely Warm: Fl is likely above top of profile
        if all(p['temp'] >= 0 for p in profile):
             top = profile[-1]
             return round(top['z'] + (top['temp'] / 0.0065))
             
        return surface_elevation

    @staticmethod
    def calculate_bourgouin_areas(profile: list) -> dict:
        """
        Calculates Positive (Melting) and Negative (Refreezing) areas.
        CRITICAL FIX: Only counts Negative Area that occurs BELOW the highest melting layer.
        The cold upper atmosphere (snow source) should NOT count as refreezing energy.
        """
        if not profile or len(profile) < 2:
            return {"positive": 0, "negative": 0}
            
        # Ensure profile is sorted by height (Surface -> Top)
        sorted_profile = sorted(profile, key=lambda x: x['z'])
        
        # 1. Identify the highest point where T > 0 (Top of the melting layer)
        # If the entire profile is < 0, then melting energy is 0.
        highest_warm_z = -9999
        has_warm_layer = False
        
        for p in sorted_profile:
            if p['temp'] > 0:
                has_warm_layer = True
                if p['z'] > highest_warm_z:
                    highest_warm_z = p['z']
                    
        if not has_warm_layer:
            # All cold -> Pure Snow
            return {"positive": 0, "negative": 0}

        pos_area = 0.0
        neg_area = 0.0
        
        for i in range(len(sorted_profile) - 1):
            p1 = sorted_profile[i]
            p2 = sorted_profile[i+1]
            
            dz = p2['z'] - p1['z']
            if dz <= 0: continue
            
            t1 = p1['temp']
            t2 = p2['temp']
            
            # Area Calculation
            # We split the segment if it crosses 0°C to be precise
            
            # Check if this segment interacts with our layers of interest
            # For POSITIVE area: Count ALL warm area (Melting energy)
            # For NEGATIVE area: Count only if we are BELOW the highest_warm_z (Refreezing energy)
            
            # Simple average temp for the layer
            avg_t = (t1 + t2) / 2.0
            
            # CROSSING CASE: The segment spans 0°C
            if (t1 > 0 and t2 < 0) or (t1 < 0 and t2 > 0):
                fraction = abs(t1) / (abs(t1) + abs(t2))
                dz_1 = dz * fraction
                dz_2 = dz - dz_1
                
                # Part 1 (Triangle starting at t1, ending at 0)
                # Area = 0.5 * base * height = 0.5 * dz_1 * t1
                if t1 > 0: 
                    pos_area += 0.5 * t1 * dz_1
                else:
                    # Only count neg if below highest warm z
                    if p1['z'] < highest_warm_z:
                        neg_area += 0.5 * abs(t1) * dz_1
                        
                # Part 2 (Triangle starting at 0, ending at t2)
                # Area = 0.5 * base * height = 0.5 * dz_2 * t2
                if t2 > 0:
                    pos_area += 0.5 * t2 * dz_2
                else:
                    if p2['z'] < highest_warm_z:
                         neg_area += 0.5 * abs(t2) * dz_2

            # NON-CROSSING: Entirely Warm or Entirely Cold
            # Trapezoidal Rule: Area = avg_height * width
            elif t1 >= 0 and t2 >= 0:
                pos_area += avg_t * dz
            else:
                # Entirely Cold
                if p2['z'] <= highest_warm_z: 
                    neg_area += abs(avg_t) * dz
                    
        return {"positive": round(pos_area, 1), "negative": round(neg_area, 1)}

    # Melting energy, as metres of air times degrees above zero. Below the first value flakes
    # reach the ground as snow; above the second they have melted completely.
    SNOW_MAX_MELTING = 100
    MIX_MAX_MELTING = 300

    @staticmethod
    def with_wet_bulb(profile: list) -> list:
        """
        The profile with wet-bulb instead of air temperature. A falling flake cools itself by
        evaporation, so this is the temperature it feels: in dry air snow survives well above 0 °C.
        """
        return [{"z": p["z"], "temp": SnowPredictor.calculate_wet_bulb(p["temp"], p["rh"], p["pressure"])} for p in profile]

    @staticmethod
    def interpolate(profile: list, z: float, key: str = "temp") -> float:
        """A value of the profile at height z; beyond its ends the last value, for temperature with 6.5 °C per km."""
        lapse = -0.0065 if key == "temp" else 0
        if z <= profile[0]["z"]:
            return profile[0][key] + (z - profile[0]["z"]) * lapse
        if z >= profile[-1]["z"]:
            return profile[-1][key] + (z - profile[-1]["z"]) * lapse
        for low, high in zip(profile, profile[1:]):
            if low["z"] <= z <= high["z"]:
                return low[key] + (z - low["z"]) / (high["z"] - low["z"]) * (high[key] - low[key])

    @staticmethod
    def calculate_snow_line(wet_bulb_profile: list) -> int:
        """
        The height down to which it snows: from the top downwards, where the air has collected
        enough melting energy to turn snow into sleet. Same rule as in determine_precip_type, so the
        line and the type of precipitation always agree. The lowest point if it snows all the way.
        """
        step = 10
        melting = 0.0
        z = wet_bulb_profile[-1]["z"]
        # A profile that is still warm at its top: the snow line is up there.
        melting += max(0.0, wet_bulb_profile[-1]["temp"]) ** 2 / (2 * 0.0065)
        while z > wet_bulb_profile[0]["z"]:
            if melting >= SnowPredictor.SNOW_MAX_MELTING:
                return round(z)
            melting += max(0.0, SnowPredictor.interpolate(wet_bulb_profile, z - step / 2)) * step
            z -= step
        return round(wet_bulb_profile[0]["z"])

    @staticmethod
    def determine_precip_type(temp: float, elevation: float, wet_bulb_profile: list) -> dict:
        """
        What falls at this elevation, from the air above it (Bourgouin's method with wet-bulb
        temperatures): how much warm air a flake passes, and whether it freezes again below.
        """
        above = [{"z": elevation, "temp": SnowPredictor.interpolate(wet_bulb_profile, elevation)}]
        above += [p for p in wet_bulb_profile if p["z"] > elevation]
        areas = SnowPredictor.calculate_bourgouin_areas(above)
        melting, refreezing = areas["positive"], areas["negative"]

        if melting < SnowPredictor.SNOW_MAX_MELTING:
            kind = "Wet Snow" if temp > 0 else "Snow"
        elif refreezing > 400 or (refreezing > 150 and refreezing > 0.3 * melting):
            kind = "Ice Pellets"
        elif temp < 0:
            kind = "Freezing Rain"
        elif melting < SnowPredictor.MIX_MAX_MELTING:
            kind = "Mix"
        else:
            kind = "Rain"
        return {"type": kind, "areas": {"pos": melting, "neg": refreezing}}
