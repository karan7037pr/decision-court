import { type RefObject, useEffect, useState } from "react";
import type { TrialPlayer } from "@/lib/trial/player";
import type { CourtroomStage } from "@/three/stage";

export type StageStatus = "loading" | "ready" | "failed";

/**
 * Runs the frame loop: moves the player forward and draws the courtroom.
 * If 3D is not available, the trial still plays with captions only.
 */
export function useStage(
  player: TrialPlayer,
  canvasRef: RefObject<HTMLCanvasElement | null>,
  flashRef: RefObject<HTMLDivElement | null>,
): StageStatus {
  const [status, setStatus] = useState<StageStatus>("loading");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let stage: CourtroomStage | null = null;
    let stopped = false;
    let onScreen = true;
    let frame = 0;
    let last = performance.now();

    const draw = (dt: number) => stage?.render(player.getSnapshot().beat, player.time, dt) ?? 0;

    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      // Keep real time on slow devices, but do not jump ahead after a long pause.
      const dt = Math.min(0.3, (now - last) / 1000);
      last = now;
      if (!onScreen) return;
      player.tick(dt);
      const flash = draw(dt);
      if (flashRef.current) flashRef.current.style.opacity = String(flash);
    };
    frame = requestAnimationFrame(loop);

    const resize = new ResizeObserver(() => {
      stage?.resize(canvas.clientWidth, canvas.clientHeight);
      draw(0); // resizing clears the canvas, so redraw at once to avoid a blank flash
    });
    const visibility = new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting));
    resize.observe(canvas);
    visibility.observe(canvas);

    const start = async () => {
      // Loaded separately, so the page and its text appear before the 3D code arrives.
      const [{ CourtroomStage }] = await Promise.all([import("@/three/stage"), document.fonts.ready]);
      if (stopped) return;
      const serifFont = getComputedStyle(document.body).getPropertyValue("--font-caslon") || "Georgia, serif";
      // Only the name plate needs this font, so carry on without it if it fails.
      await document.fonts.load(`40px ${serifFont}`).catch(() => {});
      if (stopped) return;
      stage = new CourtroomStage(canvas, {
        calm: matchMedia("(prefers-reduced-motion: reduce)").matches,
        serifFont,
      });
      stage.resize(canvas.clientWidth, canvas.clientHeight);
      await stage.loadPeople();
      if (!stopped) setStatus("ready");
    };
    start().catch((error) => {
      console.error("The 3D courtroom could not start", error);
      if (!stopped) setStatus("failed");
    });

    return () => {
      stopped = true;
      player.pause(); // or the voice would go on after leaving the page
      cancelAnimationFrame(frame);
      resize.disconnect();
      visibility.disconnect();
      stage?.dispose();
    };
  }, [player, canvasRef, flashRef]);

  return status;
}
