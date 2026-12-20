import { describe, expect, it } from "vitest";
import { project } from "../src/app/chat/graph";
import {
  destination,
  glide,
  zoomAround,
} from "../src/app/chat/knowledge-camera";

const camera = {
  yaw: 0.4,
  pitch: -0.2,
  zoom: 2,
  panX: 30,
  panY: -12,
  width: 800,
  height: 450,
};

describe("camera moves", () => {
  it("resets home with no pan and no rotation", () => {
    expect(destination(camera, 1, { to: "home" })).toEqual({
      zoom: 1,
      panX: 0,
      panY: 0,
      yaw: 0,
      pitch: 0,
    });
  });

  it("centres a node at the new zoom", () => {
    const to = destination(camera, 3, { to: "node", u: 10, v: -4 });
    expect([to.panX, to.panY]).toEqual([-30, 12]);
  });

  it("keeps the point under the pointer still while zooming", () => {
    const before = project([0.3, 0.1, 0], camera);
    const after = project([0.3, 0.1, 0], {
      ...camera,
      ...zoomAround(camera, 3, before.x, before.y),
    });
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("clamps the zoom to its range", () => {
    expect(zoomAround(camera, 40, 0, 0).zoom).toBe(7);
    expect(zoomAround(camera, 0.1, 0, 0).zoom).toBe(0.72);
  });

  it("starts a flight where it was and ends where it aims", () => {
    const from = { zoom: 1, panX: 0, panY: 0, yaw: 0, pitch: 0 };
    const to = { zoom: 3, panX: 10, panY: 5, yaw: 1, pitch: 0.5 };
    expect(glide({ from, to, at: 0 }, 0)).toEqual(from);
    expect(glide({ from, to, at: 0 }, 1)).toEqual(to);
  });
});
