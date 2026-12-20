using System;
using System.Diagnostics;
using System.Threading;

// The CLI owns the single-dispatch lock for this entire operation. A non-null
// result means no Enter was posted. Never retry either side effect.
internal static class Submission {
    // Let the approval click settle before opening the editor. If the person
    // keeps using the desktop, leave the composer alone.
    internal static bool WaitForHandoff(Func<bool> idle) {
        for (int i = 0; i < 30; i++) {
            if (idle()) return true;
            Thread.Sleep(100);
        }
        return false;
    }

    // On a second task WinUI can report its focused input site, not the
    // top-level composer, as foreground. Never accept a sibling or another root.
    internal static bool OwnsKeyboard(IntPtr root, IntPtr foreground, IntPtr focus,
                                      IntPtr focusRoot, string foregroundClass) {
        if (root == IntPtr.Zero || focus == IntPtr.Zero || focusRoot != root) return false;
        return foreground == root ||
               (foreground == focus && foregroundClass == "InputSiteWindowClass");
    }

    internal static string Send(string text, Func<string, string> checkEditor,
                                Func<IntPtr> keyboardTarget, Action fill, Func<IntPtr, bool> submit) {
        // WinUI can report logical focus before its host has keyboard focus.
        // Wait on the empty editor only; never take focus back or type ahead.
        var clock = Stopwatch.StartNew();
        IntPtr target = IntPtr.Zero;
        while (true) {
            var problem = checkEditor("");
            if (problem != null && problem != "focus_lost") return problem;
            var current = keyboardTarget();
            if (target != IntPtr.Zero) {
                if (current != target || problem != null) return "focus_lost";
                break;
            }
            if (clock.ElapsedMilliseconds >= 1500) return problem ?? "keyboard_unavailable";
            if (problem == null) target = current;
            Thread.Sleep(40);
        }

        fill();
        // Don't leave a fixed delay between writing and Enter. Re-read the
        // editor immediately, then recheck the native target inside submit.
        var changed = checkEditor(text);
        if (changed != null) return changed;
        return submit(target) ? null : "enter_rejected";
    }
}
