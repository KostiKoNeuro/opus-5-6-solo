// Every picture in the program is painted by code at start-up into one atlas.
#pragma once
#include "util.h"

enum Spr : int {
    SP_DOT, SP_GLOW, SP_PUFF,
    SP_FLUFF0, SP_FLUFF1, SP_FLUFF2, SP_FLUFF3,
    SP_FLAKE0, SP_FLAKE1, SP_FLAKE2, SP_FLAKE3, SP_FLAKE4, SP_FLAKE5, SP_FLAKE6, SP_FLAKE7,
    SP_SOFT0, SP_SOFT1, SP_SOFT2, SP_SOFT3,
    SP_CLOD0, SP_CLOD1, SP_CLOD2, SP_CLOD3, SP_CLOD4, SP_CLOD5,
    // the inhabitants (life.cpp)
    SP_BIRD_STAND, SP_BIRD_PECK, SP_BIRD_UP, SP_BIRD_MID, SP_BIRD_DOWN,
    SP_TREE, SP_TREE_SNOW, SP_STAR,
    SP_BALL, SP_FACE, SP_SCARF, SP_ARM, SP_HAT,
    SP_DEER_A, SP_DEER_B, SP_SLEIGH,
    SP_COUNT
};

struct SprRect {
    float u0 = 0, v0 = 0, u1 = 0, v1 = 0;
    float w = 1, h = 1;  // size in atlas pixels
};

struct Atlas {
    int w = 2048, h = 1024;
    std::vector<uint32_t> px;  // premultiplied BGRA
    SprRect r[SP_COUNT];
};

// `year` picks which bird visits this winter.
void buildAtlas(Atlas& a, int year);

// The snowflake for the tray; dark on light taskbars.
HICON makeTrayIcon(int size, bool lightTaskbar);
