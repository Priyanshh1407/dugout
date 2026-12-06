# Submission: note and demo video

## The note (final, ≤ 200 words)

<!-- note:start -->
Every big match ends in the same argument: "Why did he bowl Nawaz?" Fans relive captains' calls for years, but nothing lets them test the alternative. Highlights show what happened, never what could have.

Dugout replays India vs Pakistan (T20 World Cup 2022) ball by ball and puts you in the dugout. Pick your side; the replay pauses at the 21 real captain's decisions, you make the call against a countdown, then the captain's choice is revealed after the ball and you're scored against it. Ask any what-if, in English or Hinglish, see the new odds next to reality, and share your score.

Every number comes from a ball-by-ball simulator fitted on 852 T20 matches and backtested on 634 chases it never saw (Brier 0.166 vs 0.182 for a logistic baseline). On the famous last over it says Iftikhar would have given Pakistan 89.6%, Nawaz 85.9%.

AI tools: Gemini (Groq as fallback) parses typed what-ifs and writes the commentary and explanations; a number guard rejects any figure the simulator didn't produce, so the AI can't invent stats. Claude Code helped me write the code.
<!-- note:end -->

Word count: 184 (limit 200). Count with Python, not awk: this line would match an awk range.
Every big match ends in the same argument: "Why did he bowl Nawaz?" Fans relive captains' calls for years, but nothing lets them test the alternative. Highlights show what happened, never what could have.

Dugout replays India vs Pakistan (T20 World Cup 2022) ball by ball and puts you in the dugout. Pick your side; the replay pauses at the 21 real captain's decisions, you make the call against a countdown, then the captain's choice is revealed after the ball and you're scored against it. Ask any what-if, in English or Hinglish, see the new odds next to reality, and share your score.

Every number comes from a ball-by-ball simulator fitted on 852 T20 matches and backtested on 634 chases it never saw (Brier 0.166 vs 0.182 for a logistic baseline). On the famous last over it says Iftikhar would have given Pakistan 89.6%, Nawaz 85.9%.

AI tools: Gemini (Groq as fallback) parses typed what-ifs and writes the commentary and explanations; a number guard rejects any figure the simulator didn't produce, so the AI can't invent stats. Claude Code helped me write the code.
<!-- note:end -->/{f=0}f' docs/submission.md | wc -w` (target ≤ 200).

## The 90-second video

Record at 1440 px wide, browser zoom 100%. Use these links so every take is identical. Turn captions on (burn them in or upload the captions below).

| Time | Show | Link / action | Caption |
|---|---|---|---|
| 0–10 s | Page at the start of the chase | `/?at=2.0.0&paused=1` | Every match, fans argue about the captain's calls. Nobody can test them. Until now. |
| 10–25 s | Scrub to 31/4, then the death overs | Click **31/4**, then open `/?at=2.15.5` and press Play | India 31/4. Then the death overs: the whole page heats up. |
| 25–40 s | Captain's Call for the 20th | `/?at=2.19.0` → Play → pick **Iftikhar Ahmed** | 16 needed off 6. Who bowls the 20th? Make the call before Babar does. |
| 40–55 s | Reveal: Nawaz; you 89.6% vs captain 85.9% | Let it play one ball | The captain chose Nawaz. The simulator gives Pakistan 85.9% with him, 89.6% with Iftikhar. |
| 55–65 s | Death table + a fork | Tap **Iftikhar Ahmed** in the death table | Every option, simulated 3,000 times. Bands, not guesses. |
| 65–80 s | Chase ladder, tap "required rate", type a Hinglish what-if | `/?at=2.13.0&paused=1`, type `agar Nawaz ki jagah Shadab last over daalta toh?` | Tap any term to learn it. Ask what-ifs in Hinglish. |
| 80–90 s | `/backtest` page, then the link | `/backtest` | Backtested on 634 chases it never saw. Try it: [your link] |

### Captions (SRT)

```
1
00:00:00,000 --> 00:00:10,000
Every match, fans argue about the captain's calls. Nobody can test them.

2
00:00:10,000 --> 00:00:25,000
India 31/4. Then the death overs: the whole page heats up.

3
00:00:25,000 --> 00:00:40,000
16 needed off 6. Who bowls the 20th? Make the call before Babar does.

4
00:00:40,000 --> 00:00:55,000
The captain chose Nawaz: Pakistan 85.9% with him, 89.6% with Iftikhar.

5
00:00:55,000 --> 00:01:05,000
Every option, simulated 3,000 times. Bands, not guesses.

6
00:01:05,000 --> 00:01:20,000
Tap any term to learn it. Ask what-ifs in Hinglish.

7
00:01:20,000 --> 00:01:30,000
Backtested on 634 chases it never saw. Try it yourself.
```

Before recording: clear the Captain's Call score (the **Reset** button next to "You vs the captain"), so the card appears and the score starts at 0–0.
