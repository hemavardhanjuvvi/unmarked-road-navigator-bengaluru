// Plays the Unreal game's rules without Unreal: g++ -std=c++17 -O2 test_drive.cpp -o test && ./test [first seed] [trips]
#include "../Source/Unmarked/Drive.h"
#include <cstdio>
#include <cstdlib>
#include <string>
using namespace unmarked;
int main(int argc, char** argv) {
	int bad = 0; auto check = [&](bool ok, const char* what) { std::printf("%s %s\n", ok ? "ok  " : "FAIL", what); bad += !ok; };
	for (int k = 0; k < int(Roads.size()); k++) { Drive g(k); double tight = 9; while (!g.Arrived && g.Time < 400) { g.Step(); tight = std::min(tight, g.Spare()); } std::printf("%s %s: %.0f s, never nearer to the edge than %.1f m\n", g.Arrived ? "ok  " : "FAIL", g.Name(), g.Time, tight); bad += !g.Arrived; }
	{ Drive g; g.SwitchTo(false); g.Hands.Gas = 1; for (int i = 0; i < 60; i++) g.Step(); check(g.Me.v > 9 && g.Me.v < 14, "gas for 3 s gives about 40 km/h"); g.Hands = {0, 1, 0, false}; for (int i = 0; i < 40; i++) g.Step(); check(g.Me.v < 0.5, "the brake stops it within 2 s"); for (int i = 0; i < 40; i++) g.Step(); check(g.Me.v < -1, "then the brake pedal reverses"); }
	{ Drive g; g.SwitchTo(false); const double h = g.Me.heading; g.Hands = {0.4, 0, 1, false}; for (int i = 0; i < 30; i++) g.Step(); check(Wrap(g.Me.heading - h) > 0.02, "steering left turns left"); g.Hands.Gas = 1; for (int i = 0; i < 200; i++) g.Step(); check(std::isfinite(g.Me.x) && std::abs(g.Me.x) < 230 && std::abs(g.Me.y) < 100, "the kerb holds the car on the road"); }
	{ Drive g; g.SwitchTo(false); g.Me.heading += 3; check(!g.SwitchTo(true) && !g.Auto, "automatic refuses a car facing backwards"); g.Me.heading -= 3; check(g.SwitchTo(true), "and takes one facing forwards"); }
	long steps = 0, hit = 0, cow = 0, crossing = 0; double secs = 0; int was[99] = {}; int arrived = 0, bumps = 0; std::string where; const int trips = std::atoi(argc > 2 ? argv[2] : "20"), from = std::atoi(argc > 1 ? argv[1] : "700"); for (int k = 0; k < trips; k++) { Drive g(k % int(Roads.size()), 40, from + k, true); while (!g.Arrived && g.Time < 500) { g.Step(); for (const Walker& w : g.Walkers) { crossing += w.To && !was[w.Id]; was[w.Id] = w.To; } for (const Other& o : g.Others) for (const Walker& w : g.Walkers) { const double dx = w.At.x - o.At.x, dy = w.At.y - o.At.y, c = std::cos(o.At.heading), n = std::sin(o.At.heading); if (std::abs(dx * c + dy * n) < o.L / 2 && std::abs(dy * c - dx * n) < o.W / 2) { hit++; if (w.What == Kind::Cow) cow++; } } steps++; } secs += g.Time; arrived += g.Arrived; bumps += g.Bumps; if (g.Bumps || !g.Arrived) where += std::string(" ") + g.Name() + (g.Arrived ? " touch;" : " stuck;"); }
	std::printf("     %ld crossings on foot; others overlapped someone on foot in %ld of %ld steps (%ld animals); mean %.0f s\n", crossing, hit, steps, cow, secs / std::max(1, trips));
	std::printf("     40 others on the road, people and animals: %d of %d arrived, %d touches.%s\n", arrived, trips, bumps, where.c_str()); return bad;
}
