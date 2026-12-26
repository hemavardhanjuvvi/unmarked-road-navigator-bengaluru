// The game's rules without any Unreal types, so tools/test_drive.cpp can play it by the thousand.
// Metres, seconds, radians; x east, y north. Manual driving is the same as driveByHand in game/world.js.
#pragma once
#ifdef _MSC_VER
#pragma warning(disable: 4883)          // the long list of roads is one big initializer; it need not be optimised
#endif
#include "Roads.h"
#include <random>

namespace unmarked {

struct Pedals { double Gas = 0, Brake = 0, Steer = 0; bool Hand = false; };           // Steer: left is positive
struct Other { int Id, Look; Kind What; int Dir; double S, D, V, Cruise, Side, L, W; Pose At{}; };      // Look: which model it wears
/** Someone on foot, a cow or a dog. Off: how far outside the road's edge they stand (Still) or their own line; To: the side they cross to, or 0. */
struct Walker { int Id, Look; Kind What; bool Dog, Still; int Side, Dir, To; double S, D, V, Cruise, L, W, Walked, Wait; Pose At{}; };

class Drive {
public:
	Ego Me; Pedals Hands; EgoSize Size{4.79, 1.92, 2.89};
	bool Auto = true, Arrived = false; int Bumps = 0; double Time = 0, Cruise = 10; std::vector<Other> Others; std::vector<Walker> Walkers;

	explicit Drive(int road = 0, int others = 0, unsigned seed = 1, bool life = false) : Piece(Roads[road]), Road(Piece.Left, Piece.Right), Dice(seed), Count(others), Life(life) { Restart(); }

	void Restart() {
		const Pose p = Road.ToWorld(12, 1.5); Me = {p.x, p.y, p.heading, 0, 0, 0}; Pilot = Driver(); Pilot.Plans.Size = Size; Arrived = Touching = false; Time = 0; Bumps = 0; Tick = 0;
		Others.clear();
		static constexpr struct { Kind What; double L, W, Fast; } Types[] = {{Kind::Auto, 2.7, 1.35, 7}, {Kind::Bike, 2.0, 0.75, 9}, {Kind::Car, 4.0, 1.75, 9}, {Kind::Bike, 2.0, 0.75, 8}, {Kind::Auto, 2.7, 1.35, 6.5}, {Kind::Cycle, 1.8, 0.65, 4}, {Kind::Car, 4.0, 1.75, 8}, {Kind::Bus, 10, 2.5, 7}, {Kind::Bike, 2.0, 0.75, 9}, {Kind::Truck, 7.6, 2.4, 6.5}};
		for (int i = 0; i < Count; i++) {
			const auto& t = Types[i * 7 % 10]; const int dir = i % 5 < 3 ? 1 : -1; const double s = 34 + i * (End() - 40) / std::max(1, Count) + Roll(-3, 3), v = t.Fast * Roll(0.65, 1);
			const double edge = Road.Room(s, dir) - t.W / 2 - 0.5, d = dir * Roll(std::min(edge, t.W / 2 + 0.6), edge);         // everyone keeps left, loosely
			Others.push_back({i + 1, int(Roll(0, 97)), t.What, dir, s, d, v, v, d, t.L, t.W, Facing(s, d, dir)});
		}
		PutWalkers();
	}
	const char* Name() const { return Piece.Name; }
	double End() const { return Length() - 8; }
	/** Room left between the car's side and the nearer edge. */
	double Spare() const { const auto g = Road.FromWorld(Me.x, Me.y); return std::min(Road.Room(g.s, 1) - g.d, Road.Room(g.s, -1) + g.d) - Size.W / 2; }
	/** On the raised footpath, not on the road. */
	bool OnPath(const Walker& w) const { return std::abs(w.D) > Road.Room(w.S, w.D > 0 ? 1 : -1); }
	double Progress() const { return Clamp(Place / End(), 0, 1); }

	/** One step of 1/20 second. */
	void Step(double dt = 0.05) {
		if (Arrived) return;
		Time += dt; for (Other& o : Others) Move(o, dt);
		for (Walker& w : Walkers) Walk(w, dt);
		const Ego was = Me;
		if (Auto) { if (Tick++ % 3 == 0) Look(); ByItself(dt); } else ByHand(dt);
		KeepOnRoad(was);
		const auto at = Road.FromWorld(Me.x, Me.y); Place = at.s; Arrived = Place > End(); if (Arrived) Me.v = Me.a = 0;
		bool touch = false; for (const Other& o : Others) touch |= Touches(o.At, o.L, o.W);
		for (Walker& w : Walkers) if (Touches(w.At, w.L, w.W)) { touch = true; w.D += 3 * dt * (w.D > at.d ? 1 : -1); w.Wait = 0; }       // jumps aside
		if (touch && !Touching) Bumps++;
		if (touch) Me.v *= 0.5;
		Touching = touch;
	}
	/** Automatic only goes on from a car that faces along the road; false means turn it round first. */
	bool SwitchTo(bool automatic) {
		if (automatic && !Auto) { if (std::cos(Me.heading - Road.FromWorld(Me.x, Me.y).heading) < 0.3) return false; Pilot = Driver(); Pilot.Plans.Size = Size; Tick = 0; Me.a = 0; }
		Auto = automatic; return true;
	}

private:
	const RoadPiece& Piece; Guide Road; Driver Pilot; std::mt19937 Dice; int Count, Tick = 0; bool Life; double Place = 0; bool Touching = false;
	double Roll(double a, double b) { return std::uniform_real_distribution<double>(a, b)(Dice); }
	double Length() const { const auto &L = Piece.Left, &R = Piece.Right; double sum = 0; for (size_t i = 1; i < L.size(); i++) sum += std::hypot(L[i].x + R[i].x - L[i - 1].x - R[i - 1].x, L[i].y + R[i].y - L[i - 1].y - R[i - 1].y) / 2; return sum; }

	/** The road edges 12 m behind to 60 m ahead, as the cameras would give them, and everyone near. */
	void Look() {
		const auto &L = Piece.Left, &R = Piece.Right; const int n = int(L.size()), last = std::min(n - 1, int((Place + 60) / 2.5)), first = std::max(0, std::min(int((Place - 12) / 2.5), last - 12));
		const std::vector<Point> l(L.begin() + first, L.begin() + last + 1), r(R.begin() + first, R.begin() + last + 1);
		std::vector<Seen> seen;
		for (const Other& o : Others) if (std::hypot(o.At.x - Me.x, o.At.y - Me.y) < 60) seen.push_back({o.Id, o.What, o.At.x, o.At.y, std::cos(o.At.heading) * o.V, std::sin(o.At.heading) * o.V, o.At.heading, o.L, o.W});
		for (const Walker& w : Walkers) if (std::hypot(w.At.x - Me.x, w.At.y - Me.y) < (w.To || w.What == Kind::Cow ? 55 : 25)) seen.push_back({1000 + w.Id, w.What, w.At.x, w.At.y, std::cos(w.At.heading) * w.V, std::sin(w.At.heading) * w.V, w.At.heading, w.L, w.W});
		Pilot.Look(Me, Guide(l, r), seen, Cruise, 0.15);
	}
	void ByItself(double dt) {
		const Plan& plan = Pilot.Now; Pilot.Follow(Me, dt);
		Me.v = Clamp(Me.v + Me.a * dt, 0, std::max(Me.v, plan.wanted));
		if (plan.back) { Me.v = -0.6; Me.a = 0; }
		if (Me.v == 0 && Me.a < 0) Me.a = 0;
		Me.heading += Me.v * std::tan(Me.steer) / Size.Wheelbase * dt; Go(dt);
	}
	void ByHand(double dt) {
		constexpr double grip = 8;
		double push = Hands.Gas * (Me.v < 0 ? 7 : 4.6 * (1 - std::max(0.0, Me.v) / 27)) - (std::abs(Me.v) > 0.05 ? Sign(Me.v) * (0.25 + 0.0016 * Me.v * Me.v) : 0);
		if (Hands.Brake > 0) push -= Me.v > 0.3 ? Hands.Brake * grip : 2.2 * Hands.Brake;
		if (Hands.Hand) push = -Sign(Me.v) * std::min(grip * 0.8, std::abs(Me.v) / dt);
		Me.a = push; Me.v = Clamp(Me.v + push * dt, -5, 27);
		const double want = Hands.Steer * 0.56 / (1 + std::pow(Me.v / 11, 2)); Me.steer += Clamp(want - Me.steer, -1.7 * dt, 1.7 * dt);
		const double limit = grip / std::max(1.0, Me.v * Me.v); Me.heading += Me.v * Clamp(std::tan(Me.steer) / Size.Wheelbase, -limit, limit) * dt; Go(dt);
	}
	void Go(double dt) { Me.x += std::cos(Me.heading) * Me.v * dt; Me.y += std::sin(Me.heading) * Me.v * dt; }

	/** The kerb: slide along it and lose speed. */
	void KeepOnRoad(const Ego& was) {
		const auto g = Road.FromWorld(Me.x, Me.y); const double turned = std::abs(std::sin(Me.heading - g.heading)), half = (Size.W * std::sqrt(1 - turned * turned) + Size.L * turned) / 2 - 0.1;
		const double s = std::max(g.s, 3.0), d = Clamp(g.d, half - Road.Room(s, -1), Road.Room(s, 1) - half);
		if (d == g.d && s == g.s) return;
		const Pose p = Road.ToWorld(s, d); Me.x = p.x; Me.y = p.y; if (std::abs(d - g.d) > 0.02) Me.v *= 0.97;
		if (s != g.s) Me.v = std::max(0.0, was.v * 0.5);
	}
	Pose Facing(double s, double d, int dir) const { Pose p = Road.ToWorld(s, d); if (dir < 0) p.heading += Pi; return p; }
	/** A walk line's point near s: x metres outside the edge, y free room round it. */
	Point Line(double s, int side) const { const auto& w = side > 0 ? Piece.WalkLeft : Piece.WalkRight; return w[size_t(Clamp(std::round(s / 2.5), 0, double(w.size()) - 1))]; }
	void PutWalkers() {
		Walkers.clear(); if (!Life) return;
		const int people = std::min(60, int(End() / 6)), cows = std::min(4, 1 + int(End() / 200)), dogs = std::min(4, 1 + int(End() / 150));
		for (int i = 0; i < people + cows + dogs; i++) for (int tries = 0; tries < 20; tries++) {
			const bool person = i < people, dog = i >= people + cows; const int side = Roll(0, 1) < 0.5 ? 1 : -1, dir = Roll(0, 1) < 0.5 ? 1 : -1; const double s = Roll(person ? 8 : 45, End() - 8); const Point line = Line(s, side);
			if (person ? line.y < 0.35 : Road.Room(s, side) < 3.4) continue;
			const bool still = person && line.y > 0.88 && Roll(0, 1) < 0.3; const double speed = still ? 0 : person ? Roll(0.9, 1.5) : dog ? Roll(0.8, 1.6) : 0.4;
			Walker w{i + 1, int(Roll(0, 97)), person ? Kind::Pedestrian : Kind::Cow, dog, still, side, dir, 0, s, 0, 0, speed, person ? 0.5 : dog ? 0.8 : 2.1, person ? 0.5 : dog ? 0.4 : 0.75, 0, Roll(0, 8)};
			w.D = Belongs(w); w.At = Road.ToWorld(w.S, w.D); w.At.heading += still ? -side * Pi / 2 + Roll(-0.7, 0.7) : dir > 0 ? 0 : Pi; Walkers.push_back(w); break;
		}
	}
	/** Where this one belongs across the road: people on the footpath and to their own left, animals at the kerb. */
	double Belongs(const Walker& w) const {
		if (w.What == Kind::Cow) return w.Side * (Road.Room(w.S, w.Side) - (w.Dog ? 0.35 : 0.3));
		const Point line = Line(w.S, w.Side); return w.Side * (Road.Room(w.S, w.Side) + line.x + (w.Still ? 0.6 : 0)) + (w.Still ? 0 : w.Dir * std::min(0.25, line.y - 0.25));
	}
	void Walk(Walker& w, double dt) {
		if (w.Still) return;
		const auto me = Road.FromWorld(Me.x, Me.y); const double away = Me.v * std::cos(Me.heading - me.heading); double pace = w.Cruise;
		// Is a vehicle in the strip from d1 to d2 at this s, or there within the given seconds?
		auto busy = [&](double d1, double d2, double seconds) {
			auto hits = [&](double s, double d, double v, double l, double wide) { const double gap = (w.S - s) * Sign(v), near = l / 2 + 0.6; return d + wide / 2 + 0.3 > std::min(d1, d2) && d - wide / 2 - 0.3 < std::max(d1, d2) && (std::abs(w.S - s) < near || (gap > 0 && gap - near < std::abs(v) * seconds)); };
			for (const Other& o : Others) if (hits(o.S, o.D, o.V * o.Dir, o.L, o.W)) return true;
			return hits(me.s, me.d, away, Size.L, Size.W);
		};
		w.Wait += dt; const Pose was = w.At;
		if (w.To) {                                                              // crossing: goes on when it is in someone's way, waits before stepping into it
			const double goal = w.To * (Road.Room(w.S, w.To) + Line(w.S, w.To).x), step = w.To * 1.1;
			if (!busy(w.D - 0.2, w.D + 0.2, 1.2) && busy(w.D, w.D + step, 1.6)) { pace = 0; if (w.Wait > 6) { w.To = -w.To; w.Wait = 0; } } else if (pace > 0 && w.V > 0) w.Wait = 0;
			w.V = pace; w.D += w.To * std::min(std::abs(goal - w.D), pace * dt);
			if (std::abs(goal - w.D) < 0.05) { w.Side = w.To; w.To = 0; w.Wait = -Roll(5, 40); }
			w.At = Road.ToWorld(w.S, w.D); w.At.heading += w.To ? w.To * Pi / 2 : 0; w.Walked += w.V * dt; Turn(w, was, dt); return;
		}
		const double ahead = w.S + w.Dir * 2.5;
		if (ahead < 5 || ahead > End() || (w.What != Kind::Cow && Line(ahead, w.Side).y < 0.3)) w.Dir = -w.Dir;
		if (w.What == Kind::Cow) {                                               // stands about, walks a little, and stands again when something is right in front
			if (std::fmod(w.Wait, w.Dog ? 9 : 16) > (w.Dog ? 6 : 5)) pace = 0;
			auto front = [&](double s, double d, double l, double wide) { const double g = (s - w.S) * w.Dir; return g > 0 && g < (l + w.L) / 2 + 1 && std::abs(d - w.D) < (wide + w.W) / 2 + 0.2; };
			for (const Other& o : Others) if (front(o.S, o.D, o.L, o.W)) pace = 0;
			if (front(me.s, me.d, Size.L, Size.W)) pace = 0;
		} else {
			for (const Walker& p : Walkers) if (p.Id != w.Id && !p.Still && p.Dir == w.Dir && p.What == w.What && std::abs(p.D - w.D) < 0.4) { const double g = (p.S - w.S) * w.Dir; if (g > 0 && g < 0.9) pace = std::min(pace, p.V * 0.9); }
			if (w.Wait > 15 && w.S > 25 && w.S < End() - 25 && Line(w.S, -w.Side).y > 0.35) { if (Roll(0, 1) < dt / 50 && !busy(w.D, w.D - w.Side * 4, 2.5)) { w.To = -w.Side; w.Wait = 0; } }
		}
		w.V = pace; w.S += w.V * w.Dir * dt; w.Walked += w.V * dt; w.D += Clamp(Belongs(w) - w.D, -0.5 * dt, 0.5 * dt);
		w.At = Road.ToWorld(w.S, w.D); w.At.heading += w.Dir > 0 ? 0 : Pi; Turn(w, was, dt);
	}
	/** Bodies turn round in about a second, not at once. */
	static void Turn(Walker& w, const Pose& was, double dt) { w.At.heading = was.heading + Clamp(Wrap(w.At.heading - was.heading), -3.5 * dt, 3.5 * dt); }
	/** Everyone else follows the road, keeps behind whoever is in front, and moves over a little for someone coming the other way. */
	void Move(Other& o, double dt) {
		double gap = 60, pace = o.Cruise, side = o.Side + 0.35 * std::sin(Time * 0.5 + o.Id); const auto me = Road.FromWorld(Me.x, Me.y);
		auto meet = [&](double s, double d, double v, double l, double w) {
			const double g = (s - o.S) * o.Dir - (l + o.L) / 2; if ((s - o.S) * o.Dir <= 0 || g > 60 || std::abs(d - o.D) > (w + o.W) / 2 + 0.35) return;
			if (v < -0.5) { side = o.Dir * std::max(std::abs(o.D), Road.Room(o.S, o.Dir) - o.W / 2 - 0.3); if (g < 8) pace = std::min(pace, std::max(0.0, (g - 1.5) * 0.6)); }
			else if (g < gap) { gap = g; pace = std::min(pace, std::max(0.0, v + (g - 2 - 0.6 * o.V) * 0.5)); }
		};
		for (const Other& p : Others) if (p.Id != o.Id) meet(p.S, p.D, p.V * p.Dir * o.Dir, p.L, p.W);
		// Our car standing or coming near the middle: they keep further left in good time.
		const double ours = (me.s - o.S) * o.Dir - (Size.L + o.L) / 2, slant = std::sin(Me.heading - me.heading), wide = Size.W + Size.L * std::abs(slant), need = o.Dir * me.d + (wide + o.W) / 2 + 0.5; const bool leave = ours > -Size.L - o.L && ours < 24 && Me.v * std::cos(Me.heading - me.heading) * o.Dir < 0.5 && o.Dir * me.d < o.Dir * o.D && need < Road.Room(o.S, o.Dir) - o.W / 2 - 0.2;
		double most = 99;                                                        // how far to the side it may stay, to get round an animal at the kerb
		for (const Walker& w : Walkers) {
			if (w.What != Kind::Cow && !w.To && std::abs(w.D) > Road.Room(w.S, w.Side)) continue;
			const double g = (w.S - o.S) * o.Dir - (w.L + o.L) / 2, clear = o.Dir * w.D - (w.W + o.W) / 2 - 0.45;
			if (!w.To) { if (g > -o.L - 1 && g < 24 && clear > 0.2) most = std::min(most, clear); meet(w.S, w.D, 0, w.L, w.W - 0.4); }
			else { meet(w.S, w.D, 0, w.L, w.W + 0.4); meet(w.S, w.D + w.To * 1.1, 0, w.L, w.W); }
		}
		meet(me.s, me.d, Me.v * std::cos(Me.heading - me.heading) * o.Dir, Size.L, wide);
		o.V = std::max(0.0, o.V + Clamp(pace - o.V, -6 * dt, 1.5 * dt)); o.S += o.V * o.Dir * dt;
		const double edge = Road.Room(o.S, o.Dir) - o.W / 2 - 0.3; if (leave) side = o.Dir * std::max(o.Dir * side, need);
		side = o.Dir * std::min({o.Dir * side, leave ? edge + 0.1 : edge, most});
		o.D += Clamp(side - o.D, -0.7 * dt, 0.7 * dt) * Clamp(o.V / 3, leave || (most < 90 && gap > 0.5) ? 0.3 : 0, 1);
		if (o.S > End() || o.S < 4) {                                      // drives off the end, and comes in again at the other one when there is room
			const double s = o.Dir > 0 ? 5 : End() - 1, d = o.Dir * std::min(std::abs(o.Side), Road.Room(s, o.Dir) - o.W / 2 - 0.4); bool free = std::abs(me.s - s) > 40;
			for (const Other& p : Others) if (p.Id != o.Id && p.Dir == o.Dir && std::abs(p.S - s) < 14) free = false;
			if (free) { o.S = s; o.D = d; o.V = o.Cruise * 0.6; } else { o.S = o.Dir > 0 ? End() + 500 : -500; o.V = 0; o.At = {1e4, 1e4 + 50 * o.Id, 0}; return; }
		}
		o.At = Facing(o.S, o.D, o.Dir);
	}
	bool Touches(const Pose& at, double l, double w) const {
		auto apart = [](const Pose& a, double al, double aw, const Pose& b, double bl, double bw) {
			const double c = std::cos(a.heading), n = std::sin(a.heading), dx = b.x - a.x, dy = b.y - a.y, cs = std::abs(std::cos(b.heading - a.heading)), sn = std::abs(std::sin(b.heading - a.heading));
			return std::abs(dx * c + dy * n) > (al + bl * cs + bw * sn) / 2 || std::abs(-dx * n + dy * c) > (aw + bl * sn + bw * cs) / 2;
		};
		const Pose me{Me.x, Me.y, Me.heading}; return !apart(me, Size.L, Size.W, at, l, w) && !apart(at, l, w, me, Size.L, Size.W);
	}
};

}  // namespace unmarked
