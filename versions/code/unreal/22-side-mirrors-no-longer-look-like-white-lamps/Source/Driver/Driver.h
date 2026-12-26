// The automatic driver of the browser game (src/predict.js, src/planner.js, Guide in src/perception.js and
// Simulation.drive in src/sim.js) in plain C++17, so that Unreal can use it. No Unreal types: metres, seconds, radians, y to the left.
// tools/compare_driver.sh checks that it decides the same as the JavaScript one. Change both together.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <limits>
#include <map>
#include <optional>
#include <vector>

namespace unmarked {

constexpr double Pi = 3.14159265358979323846, Step = 0.3, Crash = 1000;
constexpr int Steps = 15, Trunk = 3, Lateral = 9, MaxFutures = 12;
inline double Clamp(double x, double lo, double hi) { return x < lo ? lo : x > hi ? hi : x; }
inline double Sign(double x) { return x > 0 ? 1 : x < 0 ? -1 : 0; }
inline double Wrap(double a) { while (a > Pi) a -= 2 * Pi; while (a < -Pi) a += 2 * Pi; return a; }

enum class Kind { Auto, Bike, Car, Bus, Truck, Cycle, Pedestrian, Cow, Hidden, Cart, Pothole, Line };
enum class Guess { Hold, Inward, Outward, Brake, Along, Cross, Stay, Left, Right, Nobody, Steps, Still };
inline bool IsVehicle(Kind k) { return k <= Kind::Cycle; }
inline double SideSpeed(Kind k) { constexpr double v[] = {0.8, 1.1, 0.7, 0.5, 0.5, 0.6}; return v[int(k)]; }

struct Point { double x, y; };
struct Pose { double x, y, heading; };
struct EgoSize { double L = 4.0, W = 1.75, Wheelbase = 2.6; };
struct Ego { double x = 0, y = 0, heading = 0, v = 0, a = 0, steer = 0; };

/** A path down the middle of the free space, made from the two road edges, with the room on each side. */
class Guide {
public:
	Guide() = default;
	Guide(const std::vector<Point>& left, const std::vector<Point>& right) {
		const int n = int(left.size());
		auto mid = [&](int i) { return Point{(left[i].x + right[i].x) / 2, (left[i].y + right[i].y) / 2}; };
		for (int i = 0; i < n; i++) {
			double x = 0, y = 0, w = 0;
			for (int k = -3; k <= 3; k++) {
				const int j = i + k;
				if (j < 0 || j >= n || i - std::abs(k) < 0 || i + std::abs(k) >= n) continue;
				const double g = 4 - std::abs(k); x += mid(j).x * g; y += mid(j).y * g; w += g;
			}
			P.push_back({x / w, y / w});
		}
		S.push_back(0);
		for (int i = 1; i < n; i++) S.push_back(S[i - 1] + std::hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y));
		for (int i = 0; i < n; i++) {
			const Point a = P[std::max(0, i - 1)], b = P[std::min(n - 1, i + 1)];
			double h = std::atan2(b.y - a.y, b.x - a.x);
			if (i) { while (h - H[i - 1] > Pi) h -= 2 * Pi; while (h - H[i - 1] < -Pi) h += 2 * Pi; }
			H.push_back(h);
			RoomL.push_back(std::hypot(left[i].x - P[i].x, left[i].y - P[i].y)); RoomR.push_back(std::hypot(right[i].x - P[i].x, right[i].y - P[i].y));
		}
		Gap = S[n - 1] / (n - 1);
	}
	double Heading(double s) const { const At a = Find(s); return H[a.i] + (H[a.i + 1] - H[a.i]) * a.g; }
	double Curvature(double s) const { return (Heading(s + 4) - Heading(s - 4)) / 8; }
	double Room(double s, int side) const { const At a = Find(s); const auto& r = side > 0 ? RoomL : RoomR; return r[a.i] + (r[a.i + 1] - r[a.i]) * a.g; }
	Pose ToWorld(double s, double d) const {
		const At q = Find(s); const Point a = P[q.i], b = P[q.i + 1]; const double h = Heading(s);
		return {a.x + (b.x - a.x) * q.f - std::sin(h) * d, a.y + (b.y - a.y) * q.f + std::cos(h) * d, h};
	}
	struct Place { double s, d, heading; };
	Place FromWorld(double x, double y) const {
		int best = 0; double dist = std::numeric_limits<double>::infinity();
		for (int i = 0; i < int(P.size()); i++) { const double q = (P[i].x - x) * (P[i].x - x) + (P[i].y - y) * (P[i].y - y); if (q < dist) { dist = q; best = i; } }
		double s = S[best];
		for (int k = 0; k < 4; k++) { const Pose c = ToWorld(s, 0); s += (x - c.x) * std::cos(c.heading) + (y - c.y) * std::sin(c.heading); }
		const Pose c = ToWorld(s, 0);
		return {s, -(x - c.x) * std::sin(c.heading) + (y - c.y) * std::cos(c.heading), c.heading};
	}

private:
	struct At { int i; double f, g; };
	At Find(double s) const {
		const int n = int(S.size()); int i = int(Clamp(std::floor(s / Gap), 0, n - 2));
		while (i > 0 && S[i] > s) i--;
		while (i < n - 2 && S[i + 1] < s) i++;
		const double f = (s - S[i]) / (S[i + 1] - S[i]); return {i, f, Clamp(f, 0, 1)};
	}
	std::vector<Point> P; std::vector<double> S, H, RoomL, RoomR; double Gap = 1;
};

/** What the car sees of one road user. Set these on every look; the driver keeps the rest itself, by id. */
struct Seen { int id; Kind kind; double x, y, vx, vy, heading, L, W; bool fresh = true; };

struct Motion { double s, d, vs, vd, L, W, acc = 0, crossDir = 1, inward = -1; };
using Path = std::array<Point, Steps + 1>;                       // x is s, y is d
struct Option { Guess name; double p; Path path; bool empty = false; };
struct Prediction { int id; Kind kind; Motion m; std::vector<Option> guesses; };

/** Several guesses about what each road user does next, weighed again at every look by how it really moves. */
class Foresight {
public:
	std::vector<Prediction> Predict(const std::vector<Seen>& seen, const Guide& guide, double egoS, double dt) {
		std::vector<Prediction> out; std::map<int, Memory> kept;
		for (const Seen& t : seen) {
			Memory k; if (auto it = Known.find(t.id); it != Known.end()) k = it->second;
			const auto f = guide.FromWorld(t.x, t.y); const double c = std::cos(f.heading), n = std::sin(f.heading);
			const double sn = std::abs(std::sin(t.heading - f.heading)), cs = std::abs(std::cos(t.heading - f.heading));
			Motion m{f.s, f.d, t.vx * c + t.vy * n, -t.vx * n + t.vy * c, t.L * cs + t.W * sn, t.W * cs + t.L * sn};
			if (t.kind == Kind::Cow) m.W = std::max(m.W, 1.7);
			const double speed = std::abs(m.vs);
			k.acc = k.known ? k.acc + 0.3 * ((speed - k.speed) / dt - k.acc) : 0; k.speed = speed; m.acc = k.acc;
			m.crossDir = std::abs(m.vd) > 0.4 ? Sign(m.vd) : m.d != 0 ? -Sign(m.d) : 1;
			const double inward = m.d != 0 ? -Sign(m.d) : -1;
			if (!k.known || (inward != k.inward && std::abs(m.d) > 1.5)) {
				if (k.known && k.belief.size() == 4) std::swap(k.belief[1].second, k.belief[2].second);       // inward and outward change places
				k.inward = inward;
			}
			m.inward = k.inward; k.known = true;
			Prediction p{t.id, t.kind, m, {}};
			Weigh(k, t, m, dt);
			for (auto& [name, share] : k.belief) p.guesses.push_back({name, share, Rollout(t.kind, name, m, guide)});
			std::stable_sort(p.guesses.begin(), p.guesses.end(), [](const Option& a, const Option& b) { return a.p > b.p; });
			out.push_back(p);
			if (t.L > 3.5 && speed < 0.5 && f.s > egoS) {                      // someone may stand unseen beyond a stopped vehicle
				k.watched += dt; const double dir = m.d != 0 ? -Sign(m.d) : 1;
				const Motion h{m.s + m.L / 2 + 0.8, m.d + dir * (m.W / 2 - 0.3), 0, 0, 0.6, 0.6, 0, dir, 0}; const double steps = 0.10 / (1 + k.watched / 3);
				out.push_back({-t.id - 1, Kind::Hidden, h, {{Guess::Nobody, 1 - steps, Rollout(Kind::Hidden, Guess::Nobody, h, guide), true}, {Guess::Steps, steps, Rollout(Kind::Hidden, Guess::Steps, h, guide)}}});
			}
			kept[t.id] = k;
		}
		Known = std::move(kept); return out;
	}

private:
	using Belief = std::vector<std::pair<Guess, double>>;
	struct Memory { bool known = false; double acc = 0, speed = 0, inward = -1, watched = 0; Belief belief; };
	std::map<int, Memory> Known;

	static Belief Prior(Kind k) {
		auto v = [](double a, double b, double c, double d) { return Belief{{Guess::Hold, a}, {Guess::Inward, b}, {Guess::Outward, c}, {Guess::Brake, d}}; };
		switch (k) {
			case Kind::Auto: return v(0.60, 0.14, 0.12, 0.14);
			case Kind::Bike: return v(0.62, 0.18, 0.14, 0.06);
			case Kind::Car: return v(0.76, 0.08, 0.08, 0.08);
			case Kind::Bus: return v(0.80, 0.05, 0.05, 0.10);
			case Kind::Truck: return v(0.82, 0.05, 0.05, 0.08);
			case Kind::Cycle: return v(0.74, 0.12, 0.08, 0.06);
			case Kind::Pedestrian: return {{Guess::Along, 0.80}, {Guess::Cross, 0.20}};
			case Kind::Cow: return {{Guess::Stay, 0.70}, {Guess::Left, 0.15}, {Guess::Right, 0.15}};
			default: return {{Guess::Still, 1}};
		}
	}
	static void Weigh(Memory& k, const Seen& t, const Motion& m, double dt) {
		const Belief prior = Prior(t.kind); if (k.belief.empty()) k.belief = prior;
		if (prior.size() == 1) return;
		const double spread = t.kind == Kind::Pedestrian ? 0.4 : t.kind == Kind::Cow ? 0.3 : 0.45; double total = 0;
		for (auto& [name, share] : k.belief) {
			double vd = IsVehicle(t.kind) && std::abs(m.vd) > 1 ? m.vd : 0, a = 0;
			switch (name) {
				case Guess::Inward: vd = m.inward * SideSpeed(t.kind); break;
				case Guess::Outward: vd = -m.inward * SideSpeed(t.kind); break;
				case Guess::Brake: vd = 0; a = -2.5; break;
				case Guess::Cross: vd = m.crossDir * 1.3; break;
				case Guess::Left: vd = std::max(0.6, m.vd); break;
				case Guess::Right: vd = std::min(-0.6, m.vd); break;
				default: break;
			}
			const double z = std::pow((m.vd - vd) / spread, 2) + std::pow((m.acc - a) / 1.8, 2);
			if (t.fresh) share *= std::exp(-0.5 * std::min(z, 12.0) * dt * 4.5);
			total += share;
		}
		const double forget = std::min(1.0, dt * 0.8);
		for (size_t i = 0; i < k.belief.size(); i++) k.belief[i].second = (1 - forget) * (k.belief[i].second / total) + forget * prior[i].second;
	}
	static Path Rollout(Kind kind, Guess name, const Motion& m, const Guide& guide) {
		Path path; double s = m.s, d = m.d, vs = m.vs, vd = m.vd; const double heading = vs < 0 ? -1 : 1, start = d; const bool vehicle = IsVehicle(kind);
		const bool crossing = std::abs(vd) > 1 && std::abs(std::atan2(vd, std::abs(vs))) > 0.5;
		const double fade = crossing ? 1 : std::abs(vd) > 0.35 ? 0.92 : 0.75, slowing = vehicle && m.acc < -0.8 ? std::min(5.0, -m.acc) : 0;
		for (int i = 0; i <= Steps; i++) {
			path[i] = {s, d};
			const double drop = name == Guess::Brake ? std::max(2.5, slowing) : slowing;
			if (drop) vs = heading * std::max(0.0, std::abs(vs) - drop * Step);
			if (vehicle) {
				if (name == Guess::Hold || name == Guess::Brake) vd *= fade;
				else {
					const double toward = name == Guess::Inward ? m.inward : -m.inward, quick = std::max(0.0, m.vd * toward);
					vd = std::abs(d - start) < (quick > 0.6 ? 3 : 1.8) ? toward * std::min(std::max(SideSpeed(kind), quick), 0.35 * std::abs(vs)) : 0;
				}
			} else switch (name) {
				case Guess::Cross: vd = m.crossDir * std::max(1.2, std::abs(m.vd)); vs *= 0.6; break;
				case Guess::Along: vd *= 0.5; break;
				case Guess::Left: vd = std::max(0.7, m.vd); break;
				case Guess::Right: vd = std::min(-0.7, m.vd); break;
				case Guess::Stay: vs *= 0.5; vd *= 0.5; break;
				case Guess::Steps: vd = std::abs(d - start) < 1.3 ? m.crossDir * 1.4 : 0; break;
				default: break;
			}
			s += vs * Step; d += vd * Step;
			if (vehicle && !crossing) { const double w = m.W / 2; d = Clamp(d, std::min(start, -guide.Room(s, -1) + w), std::max(start, guide.Room(s, 1) - w)); }
		}
		return path;
	}
};

struct Plan { double accel = 0, target = 0, startV = 0, wanted = 0; bool back = false; };

/** Picks a first move that suits every future, with a separate way on for each of them. */
class Planner {
public:
	EgoSize Size; double Waiting = 0;
	bool Aside = false;                                             // an ambulance is behind: hold to the left edge
	Plan Decide(double s, double d, double v, double headingError, const Guide& guide, const std::vector<Prediction>& all, double cruise, double dt) {
		const State start{s, d, v, 0}; const double slope = std::tan(Clamp(headingError, -0.9, 0.9));
		Waiting = v < 0.4 ? Waiting + dt : 0;
		std::vector<const Prediction*> near; for (const auto& p : all) if (Matters(p, start)) near.push_back(&p);
		double bend = 0; for (double q = s; q < s + 25; q += 5) bend = std::max(bend, std::abs(guide.Curvature(q)));
		const double wanted = std::min(cruise, std::sqrt(2.4 / std::max(bend, 1e-3)));
		const Context ctx{guide, near, wanted, Clamp(1 - Waiting / 12, 0.35, 1)};
		const double ahead = s + std::max(8.0, v * 2), hi = guide.Room(ahead, 1) - Size.W / 2 - 0.25, lo = -guide.Room(ahead, -1) + Size.W / 2 + 0.25;
		std::vector<double> targets; for (int i = 0; i < Lateral; i++) targets.push_back(lo + (hi - lo) * i / (Lateral - 1));
		const auto futures = Futures(near, start);
		struct Move { double target, accel, bound; Piece trunk; Cost cost; };
		std::vector<Move> moves; std::vector<double> first{Clamp(d, lo, hi)}; first.insert(first.end(), targets.begin(), targets.end());
		for (double target : first) for (double accel : {-7.0, -4.0, -2.2, -1.0, 0.0, 1.3}) {
			Piece trunk = Make(start, slope, target, accel, Trunk, ctx.wanted);
			if (trunk.bend > 0.22 && accel > -4) continue;
			Cost cost = Score(trunk.states, 0, ctx); double worst = -std::numeric_limits<double>::infinity();
			for (const auto& f : futures) worst = std::max(worst, In(cost, f) * std::min(1.0, f.p / 0.12));
			const double base = accel * accel * 0.5 * Trunk * Step + (accel < -4 ? 6 : 0) + 0.8 * std::abs(target - LastTarget.value_or(d));
			moves.push_back({target, accel, base + cost.fixed + 0.5 * worst, std::move(trunk), std::move(cost)});
		}
		std::stable_sort(moves.begin(), moves.end(), [](const Move& a, const Move& b) { return a.bound < b.bound; });
		const Move* best = nullptr; double low = 0;
		for (const Move& move : moves) {
			if (best && move.bound >= low) break;
			std::vector<Cost> ways;
			for (double target : targets) for (double accel : {-4.5, -1.8, 0.0, 1.3}) {
				const Piece rest = Make(move.trunk.states[Trunk - 1], move.trunk.slope, target, accel, Steps - Trunk, ctx.wanted);
				if (rest.bend > 0.22) continue;
				ways.push_back(Score(rest.states, Trunk, ctx)); ways.back().fixed += accel * accel * 0.12 * (Steps - Trunk) * Step + 0.25 * std::abs(target - move.target);
			}
			double total = move.bound;
			for (const auto& f : futures) {
				double least = std::numeric_limits<double>::infinity(); for (const Cost& w : ways) least = std::min(least, w.fixed + In(w, f));
				total += f.p * (std::min(least, 3 * Crash) + 0.5 * In(move.cost, f));
			}
			if (!best || total < low) { best = &move; low = total; }
		}
		LastTarget = best->target;
		return {best->accel, best->target, v, wanted, best->accel <= 0 && Waiting > 5 && ShouldBackUp(all, start)};
	}

private:
	struct State { double s, d, v, slope; };
	struct Piece { std::vector<State> states; double slope, bend; };
	struct Context { const Guide& guide; const std::vector<const Prediction*>& near; double wanted, patience; };
	struct Cost { double fixed = 0, usual = 0; std::vector<std::vector<double>> each; };
	struct Future { double p; int who, what; double rank; };
	std::optional<double> LastTarget;

public:
	static double Span(double v, double shift) { return Clamp(v * 2.4, std::max(5.5, std::sqrt(29 * std::abs(shift))), 24); }

private:
	static Piece Make(const State& from, double slope, double target, double accel, int count, double top) {
		const double span = Span(from.v, target - from.d), h = target - from.d, m = slope * span, a3 = 10 * h - 6 * m, a4 = -15 * h + 8 * m, a5 = 6 * h - 3 * m;
		Piece out{{}, slope, 0}; double s = from.s, v = from.v, gone = 0;
		for (int i = 0; i < count; i++) {
			const double v1 = Clamp(v + accel * Step, 0, std::max(v, top)), ds = (v + v1) / 2 * Step; gone += ds; s += ds; v = v1;
			const double u = Clamp(gone / span, 0, 1), u2 = u * u, u3 = u2 * u;
			out.slope = (m + 3 * a3 * u2 + 4 * a4 * u3 + 5 * a5 * u3 * u) / span;
			out.bend = std::max(out.bend, std::abs((6 * a3 * u + 12 * a4 * u2 + 20 * a5 * u3) / (span * span)));
			out.states.push_back({s, from.d + m * u + a3 * u3 + a4 * u3 * u + a5 * u3 * u2, v, out.slope});
		}
		return out;
	}
	bool Matters(const Prediction& p, const State& ego) const {
		const double ds = p.m.s - ego.s, touch = (p.m.W + Size.W) / 2;
		if (ds > 60 || ds < -25) return false;
		return !(ds < -(p.m.L + Size.L) / 2 && (std::abs(p.m.d - ego.d) < touch || p.m.vs < ego.v + 0.3));
	}
	bool ShouldBackUp(const std::vector<Prediction>& all, const State& ego) const {
		auto beside = [&](double d, const Motion& m, double spare) { return std::abs(d - ego.d) < (m.W + Size.W) / 2 + spare; };
		bool close = false;
		for (const auto& p : all) {
			if (p.kind == Kind::Pothole || p.kind == Kind::Hidden) continue;
			const Motion& m = p.m; const double gap = m.s - ego.s - (m.L + Size.L) / 2;
			if (m.s > ego.s && gap < 6 && std::abs(m.vs) < 0.3 && beside(m.d, m, 0.3)) close = true;
			for (const auto& g : p.guesses) for (int k = 0; k <= 7; k++) { const double ds = g.path[k].x - ego.s; if (ds < 0 && -ds < (m.L + Size.L) / 2 + 2 && beside(g.path[k].y, m, 0.3)) return false; }
		}
		return close;
	}
	static std::vector<Future> Futures(const std::vector<const Prediction*>& near, const State& ego) {
		std::vector<Future> rest, kept{{1, -1, 0, 0}};
		for (int i = 0; i < int(near.size()); i++) {
			const auto& r = *near[i]; if (r.kind == Kind::Pothole) continue;
			for (int j = 1; j < int(r.guesses.size()); j++) rest.push_back({r.guesses[j].p / r.guesses[0].p, i, j, r.guesses[j].p / (1 + std::abs(r.m.s - ego.s) / 25)});
		}
		std::stable_sort(rest.begin(), rest.end(), [](const Future& a, const Future& b) { return a.rank > b.rank; });
		for (int i = 0; i < int(rest.size()) && i < MaxFutures - 1; i++) kept.push_back(rest[i]);
		double sum = 0; for (const auto& f : kept) sum += f.p;
		for (auto& f : kept) f.p /= sum;
		return kept;
	}
	static double In(const Cost& c, const Future& f) { return f.who < 0 ? c.usual : c.usual - c.each[f.who][0] + c.each[f.who][f.what]; }
	Cost Score(const std::vector<State>& states, int offset, const Context& x) const {
		Cost c;
		for (const State& p : states) {
			const double left = x.guide.Room(p.s, 1), right = x.guide.Room(p.s, -1), usual = Clamp(left * 0.36, 0, left - Size.W / 2 - 0.4);
			c.fixed += Step * (0.55 * std::pow(x.wanted - p.v, 2) * (p.v < x.wanted ? 1 : 2) / std::max(4.0, x.wanted) * 3) + Step * 1.1 * std::pow(p.d - usual, 2);
			const double over = std::max(p.d + Size.W / 2 - left, -p.d + Size.W / 2 - right);
			if (over > -0.2) c.fixed += Step * 60 * (over + 0.2);
			if (over > 0.35) c.fixed += Step * 600;
			if (Aside) c.fixed += 0.9 * std::pow(p.d - (left - Size.W / 2 - 0.35), 2);
		}
		for (const auto* r : x.near) {
			std::vector<double> e; for (const auto& g : r->guesses) e.push_back(g.empty ? Caution(states, r->m) : Risk(states, offset, *r, g.path, x.patience));
			c.usual += e[0]; c.each.push_back(std::move(e));
		}
		return c;
	}
	double Caution(const std::vector<State>& states, const Motion& m) const {
		double cost = 0;
		for (const State& p : states) { const double away = std::abs(m.d - p.d) - Size.W / 2; if (m.s > p.s - 2 && m.s - p.s < 9 && away < 2.5 && p.v > 4.5) cost += Step * 1.2 * (2.5 - away) * std::pow(p.v - 4.5, 2); }
		return cost;
	}
	double Risk(const std::vector<State>& states, int offset, const Prediction& r, const Path& path, double patience) const {
		const Motion& m = r.m; double cost = 0; const double soft = r.kind == Kind::Pedestrian || r.kind == Kind::Cow || r.kind == Kind::Hidden ? 0.9 : 0.6;
		const double drift = 0.04 + (std::abs(m.vd) > 1 ? 0.12 * std::abs(m.vd) : 0);
		for (int i = 0; i < int(states.size()); i++) {
			const int k = offset + i + 1; const State& p = states[i]; const double t = k * Step, ds = path[k].x - p.s, dd = path[k].y - p.d;
			const double along = std::abs(ds) - (m.L + Size.L) / 2, across = std::abs(dd) - (m.W + Size.W) / 2 - 1.2 * std::min(0.5, std::abs(p.slope));
			if (r.kind == Kind::Pothole) { if (along < 0 && across < -0.15) cost += Step * 1.2 * p.v * p.v; continue; }
			if (along < 0.4 + 0.08 * t && across < (0.15 + drift * t) * patience) { cost += Crash * std::exp(-t / 5) * (p.v < 0.2 ? 0.05 : 0.4 + (std::abs(p.v - m.vs) + 0.5) / 12); break; }
			const double margin = soft * patience; if (along < 0.5 && across < margin) cost += Step * 7 * (margin - across) * (1 + p.v);
			const double shy = r.kind == Kind::Cow ? 3 : 1.8; if (soft > 0.6 && along < 3 && across < shy && p.v > 4) cost += Step * 1.2 * (shy - across) * std::pow(p.v - 4, 2);
			const double closing = p.v - m.vs; if (IsVehicle(r.kind) && m.vs > 1 && closing > 3 && ds > -2 && along < 6 && across < 2.5) cost += Step * 0.8 * (2.5 - std::max(0.0, across)) * std::pow(closing - 3, 2);
			const double headway = 3 * patience + 0.8 * p.v; if (ds > 0 && along < headway && across < 0.1) cost += Step * 14 * (1 - along / headway);
		}
		return cost;
	}
};

/** The whole driver: call Look about 7 times a second, then Follow on every frame. */
class Driver {
public:
	Planner Plans; Foresight Sight; Guide Road; Plan Now;
	void Look(const Ego& ego, Guide road, const std::vector<Seen>& seen, double cruise, double dt) {
		for (const Seen& t : seen) if (t.kind == Kind::Line) Plans.Waiting = 0;      // waiting at a signal is not being stuck
		Road = std::move(road); const auto g = Road.FromWorld(ego.x, ego.y);
		Now = Plans.Decide(g.s, g.d, ego.v, Wrap(ego.heading - g.heading), Road, Sight.Predict(seen, Road, g.s, dt), cruise, dt);
	}
	/** Sets the wheel angle and the push or brake that the plan asks for, with the limits of a real car. */
	void Follow(Ego& ego, double dt) const {
		const auto g = Road.FromWorld(ego.x, ego.y); const double reach = std::max(3.2, ego.v * 0.75), slope = std::tan(Clamp(Wrap(ego.heading - g.heading), -0.9, 0.9));
		const double h = Now.target - g.d, span = Planner::Span(std::max(ego.v, Now.startV), h), u = Clamp(reach / span, 0, 1), m = slope * span;
		const double aimD = g.d + m * u + (10 * h - 6 * m) * std::pow(u, 3) + (-15 * h + 8 * m) * std::pow(u, 4) + (6 * h - 3 * m) * std::pow(u, 5);
		const Pose aim = Road.ToWorld(g.s + reach, aimD); const double angle = Wrap(std::atan2(aim.y - ego.y, aim.x - ego.x) - ego.heading);
		const double bend = Clamp(2 * std::sin(angle) / reach, -0.2, 0.2), limit = ego.v > 1 ? 4.5 / (ego.v * ego.v) : 0.2;
		const double steer = Now.back ? 0 : std::atan(Clamp(bend, -limit, limit) * Plans.Size.Wheelbase);
		ego.steer += Clamp(steer - ego.steer, -0.9 * dt, 0.9 * dt);
		const double jerk = Now.accel < ego.a ? 25 : 6; ego.a += Clamp(Now.accel - ego.a, -jerk * dt, jerk * dt);
	}
};

}  // namespace unmarked
