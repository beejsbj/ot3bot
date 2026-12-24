// OT3Bot: OpenBot's motion hooks, without its per-feature motion settings and low-power mode.
import { useReducedMotion as useSystemReducedMotion } from "react-native-reanimated";

export function useReducedMotion(): boolean {
  return useSystemReducedMotion();
}

export type TransitionMode = "blur" | "fade" | "none";

export function useTransitionMode(_name?: string): TransitionMode {
  return useReducedMotion() ? "fade" : "blur";
}

export function useMotionPreference(_name?: string): boolean {
  return !useReducedMotion();
}

export function useLoopingMotion(): boolean {
  return !useReducedMotion();
}

export function useLoopingMotionPreference(_name?: string): boolean {
  return !useReducedMotion();
}
