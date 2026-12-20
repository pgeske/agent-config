using System;

// Test the same decision path as the Windows worker without touching a desktop.
internal static class SubmissionTests {
    static void Scenario(string name, IntPtr[] targets, string editorProblem,
                         string expected, int expectedWrites, int expectedPosts) {
        int reads = 0, writes = 0, posts = 0;
        string draft = "";
        Func<IntPtr> keyboard = () => targets[Math.Min(reads++, targets.Length - 1)];
        string result = Submission.Send("test", value => {
            if (value != draft) throw new Exception("Wrong expected draft");
            if (editorProblem == "preexisting") return "draft_changed";
            return writes > 0 ? editorProblem : null;
        }, keyboard, () => {
            writes++;
            draft = "test";
        }, target => {
            if (keyboard() != target) return false;
            posts++;
            return true;
        });
        if (result != expected || writes != expectedWrites || posts != expectedPosts)
            throw new Exception(name + ": " + result + " writes=" + writes + " posts=" + posts);
    }

    public static void Run() {
        int reads = 0;
        if (!Submission.WaitForHandoff(() => ++reads >= 3) || reads != 3)
            throw new Exception("Did not wait for the approval click to settle");
        if (Submission.WaitForHandoff(() => false))
            throw new Exception("Interrupted an active user");
        var none = IntPtr.Zero;
        var a = new IntPtr(1);
        var b = new IntPtr(2);
        var sibling = new IntPtr(3);
        const string site = "InputSiteWindowClass";
        if (!Submission.OwnsKeyboard(a, a, b, a, "WinUIDesktopWin32WindowClass") ||
            !Submission.OwnsKeyboard(a, b, b, a, site))
            throw new Exception("Rejected the composer or its own focused input site");
        if (Submission.OwnsKeyboard(a, b, b, sibling, site) ||
            Submission.OwnsKeyboard(a, sibling, b, a, site) ||
            Submission.OwnsKeyboard(a, b, b, a, "OtherWindow") ||
            Submission.OwnsKeyboard(a, a, b, sibling, site) ||
            Submission.OwnsKeyboard(a, a, none, a, site))
            throw new Exception("Accepted a different keyboard target");
        Scenario("late focus", new[]{none, none, a}, null, null, 1, 1);
        Scenario("same session again", new[]{a}, null, null, 1, 1);
        Scenario("no keyboard", new[]{none}, null, "keyboard_unavailable", 0, 0);
        Scenario("focus moved before fill", new[]{a, b}, null, "focus_lost", 0, 0);
        Scenario("user draft", new[]{a}, "preexisting", "draft_changed", 0, 0);
        Scenario("edit during fill", new[]{a}, "draft_changed", "draft_changed", 1, 0);
        Scenario("focus lost after fill", new[]{a}, "focus_lost", "focus_lost", 1, 0);
        Scenario("different editor", new[]{a}, "editor_changed", "editor_changed", 1, 0);
        Scenario("different target at Enter", new[]{a, a, b}, null, "enter_rejected", 1, 0);
        Scenario("user resumed before Enter", new[]{a}, "input_active", "input_active", 1, 0);
        Console.WriteLine("12 submission scenarios and 7 keyboard ownership checks passed. No keyboard input generated.");
    }
}
