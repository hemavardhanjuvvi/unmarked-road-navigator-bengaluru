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

class Drive {
public:
	Ego Me; Pedals Hands; EgoSize Size{4.79, 1.92, 2.89};
	bool Auto = true, Arrived = false; int Bumps = 0; double Time = 0, Cruise = 10; std::vector<Other> Others;

	explicit Drive(int road = 0, int others = 0, unsigned seed = 1) : Piece(Roads[road]), Road(Piece.Left, Piece.Right), Dice(seed), Count(others) { Restart(); }

	void Restart() {
		const Pose p = Road.ToWorld(12, 1.5); Me = {p.x, p.y, p.heading, 0, 0, 0}; Pilot = Driver(); Pilot.Plans.Size = Size; Arrived = Touching = false; Time = 0; Bumps = 0; Tick = 0;
		Others.clear();
		static constexpr struct { Kind What; double L, W, Fast; } Types[] = {{Kind::Auto, 2.7, 1.35, 7}, {Kind::Bike, 2.0, 0.75, 9}, {Kind::Car, 4.0, 1.75, 9}, {Kind::Bike, 2.0, 0.75, 8}, {Kind::Auto, 2.7, 1.35, 6.5}, {Kind::Cycle, 1.8, 0.65, 4}, {Kind::Car, 4.0, 1.75, 8}, {Kind::Bus, 10, 2.5, 7}, {Kind::Bike, 2.0, 0.75, 9}, {Kind::Truck, 7.6, 2.4, 6.5}};
		for (int i = 0; i < Count; i++) {
			const auto& t = Types[i * 7 % 10]; const int dir = i % 5 < 3 ? 1 : -1; const double s = 34 + i * (End() - 40) / std::max(1, Count) + Roll(-3, 3), v = t.Fast * Roll(0.65, 1);
			const double edge = Road.Room(s, dir) - t.W / 2 - 0.5, d = dir * Roll(std::min(edge, t.W / 2 + 0.6), edge);         // everyone keeps left, loosely
			Others.push_back({i + 1, int(Roll(0, 97)), t.What, dir, s, d, v, v, d, t.L, t.W, Facing(s, d, dir)});
		}
	}
	const char* Name() const { return Piece.Name; }
	double End() const { return Length() - 8; }
	/** Room left between the car's side and the nearer edge. */
	double Spare() const { const auto g = Road.FromWorld(Me.x, Me.y); return std::min(Road.Room(g.s, 1) - g.d, Road.Room(g.s, -1) + g.d) - Size.W / 2; }
	double Progress() const { return Clamp(Place / End(), 0, 1); }

	/** One step of 1/20 second. */
	void Step(double dt = 0.05) {
		if (Arrived) return;
		Time += dt; for (Other& o : Others) Move(o, dt);
		const Ego was = Me;
		if (Auto) { if (Tick++ % 3 == 0) Look(); ByItself(dt); } else ByHand(dt);
		KeepOnRoad(was);
		const auto at = Road.FromWorld(Me.x, Me.y); Place = at.s; Arrived = Place > End(); if (Arrived) Me.v = Me.a = 0;
		bool touch = false; for (const Other& o : Others) touch |= Touches(o);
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
	const RoadPiece& Piece; Guide Road; Driver Pilot; std::mt19937 Dice; int Count, Tick = 0; double Place = 0; bool Touching = false;
	double Roll(double a, double b) { return std::uniform_real_distribution<double>(a, b)(Dice); }
	double Length() const { const auto &L = Piece.Left, &R = Piece.Right; double sum = 0; for (size_t i = 1; i < L.size(); i++) sum += std::hypot(L[i].x + R[i].x - L[i - 1].x - R[i - 1].x, L[i].y + R[i].y - L[i - 1].y - R[i - 1].y) / 2; return sum; }

	/** The road edges 12 m behind to 60 m ahead, as the cameras would give them, and everyone near. */
	void Look() {
		const auto &L = Piece.Left, &R = Piece.Right; const int n = int(L.size()), last = std::min(n - 1, int((Place + 60) / 2.5)), first = std::max(0, std::min(int((Place - 12) / 2.5), last - 12));
		const std::vector<Point> l(L.begin() + first, L.begin() + last + 1), r(R.begin() + first, R.begin() + last + 1);
		std::vector<Seen> seen;
		for (const Other& o : Others) if (std::hypot(o.At.x - Me.x, o.At.y - Me.y) < 60) seen.push_back({o.Id, o.What, o.At.x, o.At.y, std::cos(o.At.heading) * o.V, std::sin(o.At.heading) * o.V, o.At.heading, o.L, o.W});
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
	/** Everyone else follows the road, keeps behind whoever is in front, and moves over a little for someone coming the other way. */
	void Move(Other& o, double dt) {
		double gap = 60, pace = o.Cruise, side = o.Side + 0.35 * std::sin(Time * 0.5 + o.Id); const auto me = Road.FromWorld(Me.x, Me.y);
		auto meet = [&](double s, double d, double v, double l, double w) {
			const double g = (s - o.S) * o.Dir - (l + o.L) / 2; if ((s - o.S) * o.Dir <= 0 || g > 60 || std::abs(d - o.D) > (w + o.W) / 2 + 0.35) return;
			if (v < -0.5) { side = o.Dir * std::max(std::abs(o.D), Road.Room(o.S, o.Dir) - o.W / 2 - 0.3); if (g < 8) pace = std::min(pace, std::max(0.0, (g - 1.5) * 0.6)); }
			else if (g < gap) { gap = g; pace = std::min(pace, std::max(0.0, v + (g - 2 - 0.6 * o.V) * 0.5)); }
		};
		for (const Other& p : Others) if (p.Id != o.Id) meet(p.S, p.D, p.V * p.Dir * o.Dir, p.L, p.W);
		meet(me.s, me.d, Me.v * std::cos(Me.heading - me.heading) * o.Dir, Size.L, Size.W);
		o.V = std::max(0.0, o.V + Clamp(pace - o.V, -6 * dt, 1.5 * dt)); o.S += o.V * o.Dir * dt;
		const double edge = Road.Room(o.S, o.Dir) - o.W / 2 - 0.3; side = o.Dir * std::min(o.Dir * side, edge);
		o.D += Clamp(side - o.D, -0.7 * dt, 0.7 * dt) * std::min(1.0, o.V / 3);
		if (o.S > End() || o.S < 4) {                                      // drives off the end, and comes in again at the other one when there is room
			const double s = o.Dir > 0 ? 5 : End() - 1, d = o.Dir * std::min(std::abs(o.Side), Road.Room(s, o.Dir) - o.W / 2 - 0.4); bool free = std::abs(me.s - s) > 40;
			for (const Other& p : Others) if (p.Id != o.Id && p.Dir == o.Dir && std::abs(p.S - s) < 14) free = false;
			if (free) { o.S = s; o.D = d; o.V = o.Cruise * 0.6; } else { o.S = o.Dir > 0 ? End() + 500 : -500; o.V = 0; o.At = {1e4, 1e4 + 50 * o.Id, 0}; return; }
		}
		o.At = Facing(o.S, o.D, o.Dir);
	}
	bool Touches(const Other& o) const {
		auto apart = [](const Pose& a, double al, double aw, const Pose& b, double bl, double bw) {
			const double c = std::cos(a.heading), n = std::sin(a.heading), dx = b.x - a.x, dy = b.y - a.y, cs = std::abs(std::cos(b.heading - a.heading)), sn = std::abs(std::sin(b.heading - a.heading));
			return std::abs(dx * c + dy * n) > (al + bl * cs + bw * sn) / 2 || std::abs(-dx * n + dy * c) > (aw + bl * sn + bw * cs) / 2;
		};
		const Pose me{Me.x, Me.y, Me.heading}; return !apart(me, Size.L, Size.W, o.At, o.L, o.W) && !apart(o.At, o.L, o.W, me, Size.L, Size.W);
	}
};

}  // namespace unmarked
