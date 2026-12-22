import { create } from "zustand";
import { getRedirectResult, onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "./firebase";
import { isNative } from "./platform";
import { startLive, stopLive } from "./live";
import { ensureProfile, pendingName } from "./actions";

type AuthState = { ready: boolean; user: User | null };
export const useAuth = create<AuthState>(() => ({ ready: false, user: null }));

let started = false;
export function initSession() {
  if (started) return;
  started = true;
  if (!isNative) {
    getRedirectResult(auth)
      .then((res) => {
        if (res?.user) return ensureProfile(res.user);
      })
      .catch((e) => console.warn("redirect auth", e));
  }
  onAuthStateChanged(auth, async (user) => {
    if (user) {
      // a social sign-in may land here before its profile exists
      await ensureProfile(user, pendingName ?? undefined).catch((e) => console.warn("profile", e));
      startLive(user.uid);
    } else {
      stopLive();
    }
    useAuth.setState({ ready: true, user });
  });
}
