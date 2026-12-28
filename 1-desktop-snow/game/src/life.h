// The surprises: who and what turns up in the snow.
//
//   a bird       lands on a drift, hops, pecks, flees from the cursor; another species every year
//   a fir tree   grows by the clock and lights one bulb for every day of December
//   a snowman    gets built while you are away, and waves when you come back
//   the pointer  gets snowed on when it is left alone, and shakes it off
//   a sleigh     crosses the sky on Christmas Eve and Christmas Day
//   New Year     snowflakes count down the last ten seconds, then fireworks
#pragma once
#include "util.h"

class World;
struct Ledge;

struct LifeOptions {
    float awayAfter = 240;  // seconds without input before the snowman is started
    float birdAfter = 0;    // 0 = its own pace
    float capAfter = 15;    // seconds before a resting pointer starts to collect snow
};
extern LifeOptions g_life;

class Life {
public:
    explicit Life(World& w) : w_(w) {}
    void step(float dt);
    std::string describe() const;  // for the test log

private:
    // bird
    enum BirdState { AWAY, COMING, PERCHED, LEAVING };
    struct Bird {
        BirdState st = AWAY;
        double next = 0, act = 0, until = 0;
        V2 p, v, from;
        float t = 0, dur = 1, face = 1, flap = 0, lx = 0;
        HWND host = nullptr;
        float hostX = 0, hostY = 0;
        int peck = 0, hops = 0;
        float hop = 0, hopFrom = 0, hopTo = 0, beat = 0;
    } bird_;
    void birdStep(float dt);
    bool birdSpot(HWND& h, float& lx);
    void birdFlee(V2 from, bool fright);
    void birdDraw(float dt);
    int visits_ = 0;

    // tree
    struct Tree {
        float grow = 0, sway = 0, swayV = 0, snow = 0, shy = 0, lit = 0;
        bool on = false;
        double over = 0;
    } tree_;
    void treeStep(float dt, Ledge& bar);

    // snowman
    struct Man {
        float t = -1;       // build clock, seconds; < 0 = nobody there
        float wave = 0, lean = 0;
        double greeted = 0, built = 0;
        bool away = false;
    } man_;
    void manStep(float dt, Ledge& bar);

    // snow on the resting mouse pointer
    float cap_ = 0;
    void capStep(float dt);

    // sleigh
    struct {
        float t = -1, y = 0, dir = 1;
        double next = 0;
    } sleigh_;
    void sleighStep(float dt, const SYSTEMTIME& st);

    // New Year
    struct Mote {
        V2 p, v, to;
        float hue, tw;
    };
    std::vector<Mote> sign_;
    std::wstring signText_;
    float signFade_ = 0;
    double nextRocket_ = 0;
    struct Rocket {
        V2 p, v;
        float fuse;
        int color;
    };
    std::vector<Rocket> rockets_;
    struct Flash {
        V2 p;
        float t;
        float r, g, b;
    };
    std::vector<Flash> flashes_;
    void newYearStep(float dt, const SYSTEMTIME& st);
    void spell(const std::wstring& text, V2 centre, float height);
    void burst(V2 p, int color, float k);

    World& w_;
    double born_ = 0;
};
