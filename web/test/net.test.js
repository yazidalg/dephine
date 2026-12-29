import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { pictureFor, poseOf, swing, waitingFor } from "../src/net.js";

const FRAME = 1 / 60;
const poses = ["left-2", "left-1", "still", "right-1", "right-2"];

/** Lets the bag swing for some seconds and returns how far out it was after every frame. */
function move(bag, pull, seconds, dt = FRAME) {
  const path = [];
  for (let t = 0; t < seconds; t += dt) {
    bag = swing(bag, pull, dt);
    path.push(bag.out);
  }
  return { bag, path };
}

test("the bag trails the way the net is moved", () => {
  const { bag, path } = move({ out: 0, speed: 0 }, 2, 1);
  assert.ok(path[0] < 0.2, "it does not jump along with the hand");
  assert.ok(Math.abs(bag.out - 2) < 0.05);
  assert.equal(poseOf(bag.out), "right-2");
  assert.equal(poseOf(move({ out: 0, speed: 0 }, -2, 1).bag.out), "left-2");
});

test("when the hand stops, the bag swings past the middle once and comes to rest", () => {
  const { bag, path } = move({ out: 2, speed: 0 }, 0, 1.5);
  assert.ok(Math.min(...path) < -0.1, "it swings through");
  assert.ok(Math.min(...path) > -1.2, "but not as far as it came from");
  assert.ok(Math.abs(bag.out) < 0.01 && Math.abs(bag.speed) < 0.05);
});

test("a slow computer does not make the bag run away", () => {
  const { path } = move({ out: 0, speed: 0 }, 2.2, 3, 0.05); // the longest frame scroll.js hands out
  assert.ok(Math.max(...path.map(Math.abs)) < 3);
  assert.ok(Math.abs(path.at(-1) - 2.2) < 0.05);
});

test("a pose stays until the bag is well past it, so the net does not flicker", () => {
  assert.equal(poseOf(0.5, "still"), "still");
  assert.equal(poseOf(0.5, "right-1"), "right-1");
  assert.equal(poseOf(0.9, "still"), "right-1");
  assert.equal(poseOf(99, "still"), "right-2");
  assert.equal(poseOf(-99, "right-2"), "left-2");
});

/** The pictures of one press, in order, sampled every 5 ms. `letGo` is when the button comes up. */
function press({ letGo, over = () => true, pose = "still", until = 900 }) {
  const seen = [];
  let turned = Number.POSITIVE_INFINITY;
  for (let t = 0; t < until; t += 5) {
    if (t > 0 && over(t) !== over(t - 5)) turned = -t;
    const picture = pictureFor({ over: over(t), turned: t + turned, struck: t, freed: t < letGo ? null : t - letGo, pose });
    if (picture !== seen.at(-1)?.[0]) seen.push([picture, t]);
  }
  return seen;
}
const names = (seen) => seen.map(([name]) => name);

test("a click swings the net over what it is on and back, however short it was", () => {
  const whole = ["swing-1", "swing-2", "swing-3", "swing-4", "swing-5", "up"];
  assert.deepEqual(names(press({ letGo: 10 })), whole);
  assert.deepEqual(names(press({ letGo: 130 })), whole);
});

test("while the button is held the net stays down", () => {
  const seen = press({ letGo: 600 });
  assert.deepEqual(names(seen), ["swing-1", "swing-2", "swing-3", "swing-4", "swing-5", "up"]);
  assert.equal(seen[4][1], 600);
});

test("a net that is moved away while it is down comes back as a plain one", () => {
  const seen = press({ letGo: 300, over: (t) => t < 200, pose: "right-1" });
  assert.deepEqual(names(seen), ["swing-1", "swing-2", "swing-3", "swing-4", "swing-5", "right-1"]);
});

test("over something that can be clicked the net stands up, and still leans with the movement", () => {
  const calm = { struck: Number.POSITIVE_INFINITY, freed: Number.POSITIVE_INFINITY };
  const settled = (over, pose) => pictureFor({ ...calm, over, turned: 1_000, pose });
  assert.deepEqual(poses.map((pose) => settled(true, pose)), ["up-left", "up-left", "up", "up-right", "up-right"]);
  assert.deepEqual(poses.map((pose) => settled(false, pose)), poses);
  for (const over of [true, false]) assert.equal(pictureFor({ ...calm, over, turned: 0, pose: "still" }), "rise");
});

test("while something is on its way the net gives way to a lifebuoy, and comes back after it", () => {
  const seen = (moments) => moments.map(waitingFor).filter((name, i, all) => name !== all[i - 1]);
  const ms = Array.from({ length: 120 }, (_, i) => i * 5);
  assert.deepEqual(seen(ms.map((begun) => ({ begun, done: null }))), ["net-big", "net-small", "buoy-small", "buoy-big", "buoy"]);
  assert.deepEqual(seen(ms.map((done) => ({ begun: 5_000 + done, done }))), ["buoy-big", "buoy-small", "net-small", "net-big", null]);
  assert.equal(waitingFor({ begun: -1, done: null }), null); // the swing before it has to end first
});

test("every picture is shown by a rule, and every pose has one", async () => {
  const css = await readFile(new URL("../styles.css", import.meta.url), "utf8");
  const files = await readdir(new URL("../net/", import.meta.url));
  assert.deepEqual(files.filter((file) => !css.includes(`url("net/${file}")`)), [], "pictures nobody sees");
  assert.deepEqual(files.filter((file) => !file.includes("@2x") && !files.includes(file.replace(".png", "@2x.png"))), [], "without a sharp one");

  const shown = new Set();
  const never = Number.POSITIVE_INFINITY;
  for (let t = 0; t < 600; t += 5) {
    shown.add(waitingFor({ begun: t, done: null })).add(waitingFor({ begun: 5_000, done: t }));
    for (const over of [true, false]) {
      for (const pose of poses) {
        shown.add(pictureFor({ over, pose, turned: t, struck: never, freed: never }));
        shown.add(pictureFor({ over, pose, turned: never, struck: t, freed: t < 60 ? null : t - 60 }));
      }
    }
  }
  shown.delete(null); // the net itself
  shown.delete("still"); // what the page starts with
  assert.ok(shown.size > 10);
  for (const name of shown) assert.ok(css.includes(`:root[data-net="${name}"]`), name);
});
