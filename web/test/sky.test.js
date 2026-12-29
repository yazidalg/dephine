import assert from "node:assert/strict";
import { test } from "node:test";
import { galactic, project } from "../src/sky.js";

const DEGREE = Math.PI / 180;
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`);
const CENTER = [8.55, -48]; // hours and degrees, the middle of the ship

test("the ship stands in the middle, north up and east to the left", () => {
  const [x, y] = project(...CENTER);
  near(x, 0, 1e-9, "x");
  near(y, 0, 1e-9, "y");
  assert.ok(project(8.55, -40)[1] < 0, "north is up");
  assert.ok(project(9, -48)[0] < 0, "east is on the left");
});

test("one unit is one radian around the middle, in every direction", () => {
  near(Math.hypot(...project(8.55, -47)), DEGREE, 1e-5, "a degree north");
  near(Math.hypot(...project(8.55 + 1 / 15 / Math.cos(48 * DEGREE), -48)), DEGREE, 1e-5, "a degree east");
});

test("the south pole is one point below the ship, whatever the hour", () => {
  const [x, y] = project(0, -90);
  near(x, 0, 1e-9, "x");
  near(y, 2 * Math.tan(21 * DEGREE), 1e-9, "y");
  for (const hours of [3, 11, 20.5]) near(Math.hypot(project(hours, -90)[0] - x, project(hours, -90)[1] - y), 0, 1e-9, `at ${hours} h`);
});

test("the Milky Way runs where it does in the sky", () => {
  // Right ascension, declination and galactic latitude from the catalogues.
  for (const [name, hours, degrees, latitude] of [
    ["Canopus", 6.399, -52.696, -25.29],
    ["Zeta Puppis", 8.06, -40.003, -4.71],
    ["Gamma Velorum", 8.159, -47.337, -7.69],
    ["the galactic centre", 17.7611, -29.0078, -0.05],
    ["the galactic north pole", 12.8573, 27.128, 90],
  ]) {
    near(galactic(...project(hours, degrees)), latitude, 0.1, name);
  }
});
