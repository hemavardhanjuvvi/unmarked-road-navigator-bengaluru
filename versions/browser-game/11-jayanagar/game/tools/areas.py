"""The parts of Bengaluru in the game: middle of the map (longitude, latitude), and half its width and height in metres."""
import math
AREAS = {'centre': (77.599, 12.9745, 1650, 1100), 'majestic': (77.5765, 12.9705, 1650, 1100), 'indiranagar': (77.6405, 12.9745, 1650, 1100), 'koramangala': (77.622, 12.9345, 1650, 1100), 'jayanagar': (77.5835, 12.929, 1650, 1100)}
# Known places, in metres from the middle: used for what is drawn and how crowded it is.
MARKS = {'centre': {}, 'majestic': dict(busStand=[-645, 490, -350, 890], busy=[[-25, -530, 170], [-480, 680, 330], [150, -100, 330]]), 'indiranagar': dict(stations=[[-200, 420, 'ಇಂದಿರಾನಗರ', 'Indiranagar'], [-1508, 190, 'ಹಲಸೂರು', 'Halasuru']], busy=[[-200, 430, 200], [20, -500, 330], [500, -650, 260], [-1450, 330, 200]]), 'koramangala': dict(busy=[[-640, 40, 150], [200, 40, 150]]), 'jayanagar': dict(metroColour='#2f8f4e', stations=[[-369, 940, 'ಸೌತ್ ಎಂಡ್ ಸರ್ಕಲ್', 'South End Circle'], [-370, 55, 'ಜಯನಗರ', 'Jayanagar'], [-368, -840, 'ಆರ್.ವಿ. ರಸ್ತೆ', 'RV Road']], busy=[[30, -120, 230], [560, 230, 150]])}
def pick(name):
    lon, lat, w, h = AREAS[name]; kx, ky = 111320 * math.cos(math.radians(lat)), 110574
    return lon, lat, w, h, kx, ky
