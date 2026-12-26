// Gives the C++ driver what the JavaScript one saw, and counts different decisions. See compare_driver.sh.
#include "../Source/Driver/Driver.h"
#include <chrono>
#include <iostream>
using namespace unmarked;
int main() {
	std::ios::sync_with_stdio(false); Driver driver; int looks = 0, same = 0, first, shown = 0; double ms = 0, slowest = 0; Ego e; EgoSize z; double cruise, dt; int n;
	while (std::cin >> first >> z.L >> z.W >> z.Wheelbase >> e.x >> e.y >> e.heading >> e.v >> e.a >> e.steer >> cruise >> dt >> n) {
		if (first) driver = Driver();
		driver.Plans.Size = z; std::vector<Point> l(n), r(n); for (auto& p : l) std::cin >> p.x >> p.y; for (auto& p : r) std::cin >> p.x >> p.y;
		int k; std::cin >> k; std::vector<Seen> seen(k); for (auto& t : seen) { int kind; std::cin >> t.id >> kind >> t.x >> t.y >> t.vx >> t.vy >> t.heading >> t.L >> t.W >> t.fresh; t.kind = Kind(kind); }
		double accel, target, wanted; int back, aside; std::cin >> accel >> target >> wanted >> back >> aside; driver.Plans.Aside = aside;
		const auto t0 = std::chrono::steady_clock::now(); driver.Look(e, Guide(l, r), seen, cruise, dt); const double took = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count(); ms += took; slowest = std::max(slowest, took);
		const Plan& p = driver.Now; const bool ok = p.accel == accel && std::abs(p.target - target) < 1e-6 && std::abs(p.wanted - wanted) < 1e-6 && p.back == bool(back); looks++; same += ok;
		if (!ok && shown++ < 5) std::cout << "look " << looks << ": " << p.accel << " " << p.target << " " << p.wanted << " " << p.back << " instead of " << accel << " " << target << " " << wanted << " " << back << "\n";
	}
	std::cout << same << " of " << looks << " decisions the same, " << ms / looks << " ms each, slowest " << slowest << " ms\n"; return same == looks ? 0 : 1;
}
