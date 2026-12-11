# Measuring next-session performance from logged sets (e1RM + RIR) to judge muscle recovery

Scope: choose (a) a per-set e1RM formula adjusted for reps in reserve (RIR), and (b) a performance-decrement threshold that separates "not recovered" from normal day-to-day variation. Only uses app-logged data: reps, weight_kg, RPE (1–10, 0.5 steps), set type, timestamps.

Labels: **[FACT]** = number/statement read in an opened source (locator given). **[SECONDARY]** = read in an opened secondary source that cites the original; original not opened. **[INFERENCE]** = my reasoning, not stated by any source. **chưa kiểm chứng** = source not opened; its numbers are not used.

---

## 1. 1RM prediction equations: formulas, accuracy, valid rep range

### Takeaway
Epley `1RM = w × (1 + r/30)` and Brzycki `1RM = w / (1.0278 − 0.0278 × r)` are the most widely used and are practically interchangeable at ≤10 reps. Validation studies agree that correlations with measured 1RM are high but absolute accuracy drops above about 10 reps and varies by exercise. Use them only when reps-to-failure (reps + RIR) is ≤10 (≤12 at most).

### Cited Findings
**Formulas (none of the original 1985–1994 sources were opened; formulas below come from opened secondary sources)**
- **[SECONDARY]** Epley (1985): `1RM = w × (1 + r / 30)`. Brzycki (1993): `1RM = w / (1.0278 − 0.0278 × r)`. Wathen (1994): `1RM = 100 × w / (48.8 + 53.8 × e^(−0.075 × r))`. Mayhew et al. (1992): `1RM = 100 × w / (52.2 + 41.9 × e^(−0.055 × r))` (equivalently `%1RM = 52.2 + 41.9 × e^(−0.055 × r)`). Source: Marzagao T. (2026). *A Weight-Dependent 1RM Prediction Equation Optimized on 303,494 Near-Failure Sets Across 388 Exercises*. arXiv preprint 2603.17495 (author affiliation: Fitbod, Inc., a fitness-app company; not peer-reviewed). Locator: Literature Review §1, and the benchmark-equation list in Methods. — [arXiv:2603.17495](https://arxiv.org/pdf/2603.17495)
- **[SECONDARY]** Epley is written as `1RM = load(kg) × (1 + 0.0333 × reps)` in Macarilla CT, …, Zourdos MC (2022). *Accuracy of Predicting One-Repetition Maximum from Submaximal Velocity in the Barbell Back Squat and Bench Press*. J Hum Kinet 82:201–212. doi:10.2478/hukin-2022-0046. Locator: Introduction ¶2. The same paragraph prints Brzycki with a "+" in the denominator (`1.0278 + 0.0278 × reps`), which is a typo; the correct "−" form is in Marzagao 2026. — [PMC9465738](https://pmc.ncbi.nlm.nih.gov/articles/PMC9465738/)
- **[SECONDARY]** Origins: Marzagao says Epley's equation came from a poundage chart in a University of Nebraska training manual, and Brzycki's from a practitioner article in *JOPERD*. Neither came with a reported sample. Lander (1985), O'Conner et al. (1989), Lombardi (1989) and Wathen (1994) came from manuals or textbook chapters. Mayhew et al. (1992) was fit on 435 college students doing the bench press. Locator: Literature Review §1. — [arXiv:2603.17495](https://arxiv.org/pdf/2603.17495)
- **Lombardi, O'Conner, Lander formulas: chưa kiểm chứng.** I found no opened source that prints them, so they are not given here.

**Validity / rep range**
- **[FACT]** Reynolds JM, Gordon TJ, Robergs RA (2006). *Prediction of one repetition maximum strength from multiple repetition maximum testing and anthropometry*. J Strength Cond Res 20(3):584–592. doi:10.1519/R-15304.1. PubMed 16937972. Population: 70 adults (34 men, 36 women), 18–69 y; flat barbell bench press (chest press, CP) and plate-loaded leg press (LP). Findings (Abstract):
  - Load falls nonlinearly as reps increase.
  - 5RM data predicted best: R² for 5/10/20RM was LP 0.974/0.933/0.915 and CP 0.993/0.976/0.955.
  - Regression from 5RM: LP `1RM = 1.0970 × 5RM + 14.2546` (S(y.x) 16.16 kg); CP `1RM = 1.1307 × 5RM + 0.6999` (S(y.x) 2.98 kg).
  - "no more than 10 repetitions should be used in linear equations to estimate 1RM".
  - Read via the Europe PMC abstract record. — [PubMed 16937972](https://pubmed.ncbi.nlm.nih.gov/16937972/)
- **[SECONDARY]** LeSuer DA et al. (1997). *The accuracy of prediction equations for estimating 1-RM performance in the bench press, squat, and deadlift*. JSCR 11(4):211–213. Seven equations were tested on 67 untrained college students (40 men, 27 women). Correlations were r > 0.95, but all equations significantly underestimated the deadlift 1RM. As reported by Marzagao 2026, Literature Review §2; the original is **chưa kiểm chứng**. — [arXiv:2603.17495](https://arxiv.org/pdf/2603.17495)
- **[SECONDARY]** Mayhew et al. (2008), 103 women: equations were more accurate when fewer than 10 reps to failure were used. Reported in Marzagao 2026 §2; the original (PubMed 18714230) is **chưa kiểm chứng**. — [arXiv:2603.17495](https://arxiv.org/pdf/2603.17495)
- **[SECONDARY]** DiStasio (2014): from 5RM/3RM tests, Epley and Brzycki predicted back-squat 1RM within about 2.7 kg and 3.1 kg. Reported in Macarilla 2022, Introduction ¶2. — [PMC9465738](https://pmc.ncbi.nlm.nih.gov/articles/PMC9465738/)
- **[SECONDARY]** Marzagao summarises the validation literature: correlations are typically r > 0.90, but "prediction accuracy degrades at higher repetition ranges (above approximately 10 repetitions)". Accuracy also varies by exercise, with deadlift and lower-body compound lifts showing larger errors (Literature Review §2). He also cites Nuzzo et al. (2024), a meta-regression of 952 tests, 7,289 individuals and 269 studies: exercise type was the only meaningful moderator of the reps–%1RM relationship (§3). Nuzzo 2024 itself is **chưa kiểm chứng**. — [arXiv:2603.17495](https://arxiv.org/pdf/2603.17495)
- **[FACT, preprint]** Marzagao 2026 (Abstract; Methods): Fitbod app data, 303,494 near-failure sets from 14,966 users across 388 exercises.
  - "Near-failure" means a set the user flagged AMRAP, or a later set at the same weight in the same workout with fewer reps (a "fatigue-detected" set).
  - Only the first near-failure set per user, exercise and day was kept, "the one least contaminated by accumulated fatigue".
  - Strength was assumed stable within 14-day windows.
  - With no measured 1RM, accuracy was judged by internal consistency: the within-window SD of log(e1RM).
  - The proposed weight-dependent formula cut this inconsistency by 17–22% versus Brzycki, Epley, Wathen and Mayhew. It gives `1RM = w` exactly at r = 1. — [arXiv:2603.17495](https://arxiv.org/pdf/2603.17495)
- **[FACT]** Halperin et al. 2022 (see §2): RIR predictions are more accurate when sets to failure are ≤12 reps than when they are >12 reps. This is a second, independent reason to restrict e1RM to low-rep sets. — [PubMed 34542869](https://pubmed.ncbi.nlm.nih.gov/34542869/)

### Inferences
- **[INFERENCE]** Brzycki can be rewritten as `w × 36 / (37 − r)`, because 1.0278 ≈ 37/36 and 0.0278 ≈ 1/36. My arithmetic for the two factors:

  | Reps (r) | Epley | Brzycki |
  |---|---|---|
  | 1 | 1.033 | 1.000 |
  | 5 | 1.167 | 1.125 |
  | 10 | 1.333 | 1.333 |
  | 15 | 1.500 | 1.636 |

  The two equations agree within about 4% for r ≤ 10 and diverge sharply above it. Brzycki has a pole at r = 37. For a recovery comparison, what matters is the **ratio** between sessions of the same exercise and user. Any monotone equation applied consistently to both sessions largely cancels its bias, provided the rep ranges are similar.
- **[INFERENCE]** Recommendation for the SQL view:
  - Use Epley on reps-to-failure, `e1RM = weight_kg × (1 + (reps + RIR) / 30)`, only when `reps + RIR ≤ 10`.
  - If `reps = 1 AND RIR = 0`, set `e1RM = weight_kg`. This avoids Epley's 3.3% inflation at a single rep, which Marzagao's formula and Brzycki avoid by design.
  - Optional alternative: Brzycki, `weight_kg * 36.0 / (37 - (reps + RIR))`, same cap.
- **[INFERENCE]** Because accuracy varies by exercise (LeSuer deadlift underestimation; Nuzzo 2024 exercise moderator), compare e1RM only **within the same exercise** and never across exercises. That is exactly the "consecutive sessions of the same exercise" design.

### Gaps
- The original texts of Epley 1985, Brzycki 1993, Lombardi 1989, O'Conner 1989, Wathen 1994, Mayhew 1992/2008, LeSuer 1997 and Nuzzo 2024 were not opened. All their numbers above are secondary.
- No opened source gives a per-equation mean absolute error stratified by rep band (1–5, 6–10, >10) in trained lifters.
- The Marzagao preprint's own formula is printed in the PDF text with a lost sign: `1RM = w × (1 + (r − 1)^0.85 / (? 2.55 ? 4.58 × ln(w)))`. **[INFERENCE]** The paper says a guard `k(w) ≥ 0.5` only activates for weights below 2 kg. That fits a denominator of `−2.55 + 4.58 × ln(w)`, which equals 0.62 at 2 kg. I reconstructed this sign and did not see it printed. The preprint is also non-peer-reviewed and industry-authored. Do not adopt the formula without checking the rendered PDF.

---

## 2. RPE–RIR scale: definitions, RIR accuracy, "reps to failure = reps + RIR"

### Takeaway
Zourdos et al. (2016) define the RIR-based RPE as RPE 10 = 0 RIR, RPE 9 = 1 RIR, and so on, so `RIR = 10 − RPE`. Helms et al. (2016) treat reps + RIR as roughly equivalent effort at a given load (e.g. 6 @ 0 RIR ≈ 5 @ 1 RIR ≈ 4 @ 2 RIR ≈ 3 @ 3 RIR at about 83% 1RM). RIR estimates are biased: on average people **underpredict** remaining reps by about 1 (meta-analysis). The bias is smaller near failure, with heavier loads and in later sets, so RIR-adjusted e1RM is trustworthy mainly at RPE ≥ 7–8.

### Cited Findings
- **[FACT]** Zourdos MC, Klemp A, Dolan C, Quiles JM, Schau KA, Jo E, Helms E, Esgro B, Duncan S, Garcia Merino S, Blanco R (2016). *Novel Resistance Training-Specific Rating of Perceived Exertion Scale Measuring Repetitions in Reserve*. J Strength Cond Res 30(1):267–275. doi:10.1519/JSC.0000000000001049. PubMed 26049792. Population: 29 individuals (24.0 ± 3.4 y); experienced squatters ES n = 15 (training age 5.2 ± 3.5 y) and novices NS n = 14 (0.4 ± 0.6 y); back squat. Abstract, read via the Europe PMC record:
  - "RPE-10 = 0-RIR, RPE-9 = 1-RIR, and so forth".
  - ES reported a higher RPE at 1RM than NS (p = 0.023).
  - Average velocity vs RPE: r = −0.88 in ES and r = −0.77 in NS.
  - Conclusion: the scale is "a practical method to regulate daily training load". — [PubMed 26049792](https://pubmed.ncbi.nlm.nih.gov/26049792/)
- **Half-step descriptors (9.5, 8.5, 7.5…) in Zourdos 2016 Table 1: chưa kiểm chứng.** The table was not opened, and Helms 2016 shows it only as an image with no half-point text. The commonly quoted half-step descriptors (e.g. "9.5 = could not do more reps but could do slightly more load") are therefore **not** verified here.
- **[FACT]** Helms ER, Cronin J, Storey A, Zourdos MC (2016). *Application of the Repetitions in Reserve-Based Rating of Perceived Exertion Scale for Resistance Training*. Strength Cond J 38(4):42–49. doi:10.1519/SSC.0000000000000218. Full text: [PMC4961270](https://pmc.ncbi.nlm.nih.gov/articles/PMC4961270/).
  - *Programming / Maximal strength*: "83% of 1RM is roughly equal to 6RM, therefore 6 repetitions with 0 RIR, 5 repetitions with 1 RIR, 4 repetitions with 2 RIR, or 3 repetitions with 3 RIR would all be roughly equivalent in load". This is the direct textual basis for **reps-to-failure = reps + RIR**.
  - *Hypertrophy*: "RIR-based RPE of 8–10 (RIR 0–2)". *Endurance*: "RPE of 9–10 (RIR 0–1)". *Strength*: "RPE 10 (RIR 0)". Example: "3 × 10 at RPE 8–9 (i.e., 2 or 1 RIR)".
  - Scores 5–6 are grouped as "4–6 RIR". 1–2 = "little to no effort" and 3–4 = "light effort".
  - "RIR scores should primarily be used for … sets … near, or a few repetitions short of volitional failure (RPE 7–10)". Because of inaccuracy far from failure, the scale is not appropriate for an accurate RIR gauge in power training under 80% 1RM.
  - Table 2 is a %1RM × reps × RIR chart built from the mean RIR-based RPE scores of experienced squatters. Only singles at 90 and 100% 1RM (and 8 reps at 70%) were measured; other cells are estimates. It "should not be viewed as an absolute conversion tool". The table itself is an image and was not read.
  - Benefits section: experienced squatters rated 9.80 ± 0.18 at 1RM vs 8.96 ± 0.43 for novices. Rating SDs at 100/90/75/60% 1RM were 0.32/0.92/0.97/1.18. Reported correlations from Hackett 2012 were r = 0.95 (bench) and 0.93 (squat).
  - "percentage 1RM loading does not account for day-to-day fluctuations in performance" (sleep, nutrition and life stress cited).
- **[FACT] Inconsistency inside Helms 2016:** the Introduction literally prints "(i.e., 10 RPE = 1 RIR; 9 RPE = 2 RIR, and so forth)". I confirmed this by grepping the Europe PMC full-text XML. It contradicts the rest of the article (RPE 10 = RIR 0; RPE 8–9 = 2 or 1 RIR) and the Zourdos 2016 abstract. Treat it as a typo and use `RIR = 10 − RPE`. — [PMC4961270](https://pmc.ncbi.nlm.nih.gov/articles/PMC4961270/)
- **[FACT]** Halperin I, Malleron T, Har-Nir I, Androulakis-Korakakis P, Wolf M, Fisher J, Steele J (2022). *Accuracy in Predicting Repetitions to Task Failure in Resistance Exercise: A Scoping Review and Exploratory Meta-analysis*. Sports Med 52:377–390. doi:10.1007/s40279-021-01559-x. PubMed 34542869. Population: 13 publications, 12 studies, 414 healthy participants. Abstract, read via the Europe PMC record:
  - Participants underpredicted reps to failure by **0.95 reps (95% CI 0.17–1.73)**, with I² = 97.9%.
  - Accuracy improved closer to failure (β = −0.025) and with fewer reps to failure (≤12 reps: β = 0.06; >12 reps: β = 0.47).
  - Accuracy improved slightly in later sets (β = −0.07).
  - Training status had no effect (β = −0.006), and neither did upper vs lower body (−0.58 reps, CI −2.32 to 1.16).
  - Between-participant SD was 1.45 reps (95% CI 0.99–2.12). — [PubMed 34542869](https://pubmed.ncbi.nlm.nih.gov/34542869/)
- **[SECONDARY]** Steele et al. (2017), 141 participants: experienced trainees underpredicted by about 1–2 reps and less-experienced trainees by about 4–5. Refalo et al. (2024), 24 trained (12 M/12 F), bench at 75% 1RM: mean intraset RIR error 0.65 ± 0.78 reps. Both from Marzagao 2026, Literature Review §4; originals **chưa kiểm chứng**. Note that the training-status effect in Steele differs from Halperin's pooled "no effect of training status". — [arXiv:2603.17495](https://arxiv.org/pdf/2603.17495)

### Inferences
- **[INFERENCE]** Per-set RIR is `RIR = 10 − RPE`. With 0.5-step RPE this gives fractional RIR (e.g. RPE 8.5 → 1.5 RIR), which can be used as-is in `reps + RIR`.
  - Treat RPE ≤ 6 (RIR ≥ 4) as unreliable for e1RM and exclude those sets. Helms says to use the scale mainly at RPE 7–10 and groups 5–6 as "4–6 RIR".
  - If RPE is NULL, either exclude the set or treat it as unknown. Do not assume failure. Marzagao notes that recreational users frequently stop short of failure.
- **[INFERENCE]** The systematic underprediction of about 1 rep means `reps + RIR` slightly *under*estimates true reps-to-failure, so e1RM is slightly *under*estimated. With Epley, 1 rep is about 3.3% of load. Because the bias is systematic and similar between consecutive sessions of the same user and exercise, it largely cancels in a ratio. The **random** part (between-participant SD 1.45 reps ≈ ±5% e1RM) does not cancel, and this feeds the noise threshold in §3.
- **[INFERENCE]** Prefer the session's best (max) e1RM among working sets with RPE ≥ 7 and `reps + RIR ≤ 10`, or the first such set. Later sets carry within-session fatigue. Marzagao kept only the first near-failure set per day for this reason, and Halperin notes RIR accuracy improves in later sets, so there is a trade-off.

### Gaps
- Exact half-step descriptors of the Zourdos 2016 Table 1 were not read (chưa kiểm chứng).
- Accuracy data cover mainly barbell squat and bench in young males (Helms, Limitations). No opened source covers machine or isolation exercises.
- The full text of Halperin 2022 (study-level tables) was not opened; only the abstract was.

---

## 3. Day-to-day reliability of 1RM / performance and the "not recovered" threshold

### Takeaway
The median test-retest CV of a directly measured 1RM is **4.2%** (range 0.5–12.1%). It is about 3.3% in trained and 5.5% in untrained people, and about 4.1% upper-body vs 4.7% lower-body (Grgic 2020 systematic review). Reps-to-failure at a fixed load is noisier: CV 4.8% vs 2.4% for 1RM in one bench study. A between-session e1RM drop of up to about 5% is therefore within normal variation. No opened source gives a validated "% drop = not recovered" cut-off, so the threshold below is an inference built from typical-error logic.

### Cited Findings
- **[FACT]** Grgic J, Lazinica B, Schoenfeld BJ, Pedisic Z (2020). *Test–Retest Reliability of the One-Repetition Maximum (1RM) Strength Assessment: a Systematic Review*. Sports Med Open 6:31. doi:10.1186/s40798-020-00260-z. PubMed 32681399. Populations varied (pooled studies).
  - *Abstract*: ICC 0.64–0.99 (median 0.97); **CV 0.5–12.1% (median 4.2%)**.
  - *Results, subgroups (median CV, range)*:

    | Subgroup | Median CV | Range |
    |---|---|---|
    | Trained | 3.3% | 0.5–7.8% |
    | Untrained | 5.5% | 1–12.0% |
    | ≥1 familiarisation session | 3.8% | — |
    | No familiarisation | 5.3% | — |
    | Upper-body | 4.1% | 1.0–7.9% |
    | Lower-body | 4.7% | 0.5–12.1% |
    | Single-joint | 4.1% | — |
    | Multi-joint | 4.3% | — |
    | Older adults | 5.4% | — |
    | Young/middle-aged | 3.5% | — |

  - *Results*: in 66% of analyses there was no significant change between trials. Where there was a change, retest was higher (median +5.5 kg lower-body, +1.8 kg upper-body).
  - *Limitations*: Bland–Altman 95% limits of agreement were about ±3–5 kg bench, ±8–13 kg leg press and ±10–15 kg squat.
  - No smallest worthwhile change (SWC) or minimal detectable change (MDC) was reported. — [PMC7367986](https://pmc.ncbi.nlm.nih.gov/articles/PMC7367986/)
- **[FACT]** Anders JPV, Keller JL, Smith CM, Hill EC, Housh TJ, Schmidt RJ, Johnson GO (2020). *The Effects of Asparagus racemosus Supplementation Plus 8 Weeks of Resistance Training on Muscular Strength and Endurance*. J Funct Morphol Kinesiol 5(1):4. doi:10.3390/jfmk5010004. Reliability sub-sample: 10 men (22.0 ± 2.3 y), bench press, retest 2–7 days apart. Table 2:
  - 1RM: ICC 0.994, SEM 2.53 kg, **CV 2.4%**, minimal difference 7.01 kg.
  - Reps to failure at 70% 1RM (13.8 vs 14.4 reps): ICC 0.90, SEM 0.68 reps, **CV 4.8%**, minimal difference 1.90 reps.
  - Caveat: the text in §3.1 reports slightly different means than Table 2, and the sample is small. — [PMC7739404](https://pmc.ncbi.nlm.nih.gov/articles/PMC7739404/)
- **[FACT]** Hopkins WG (2000). *Measures of reliability in sports medicine and science*. Sports Med 30(1):1–15. doi:10.2165/00007256-200030010-00001. PubMed 10907753. Abstract, read via Europe PMC:
  - The typical (standard) error is "the standard deviation of an individual's repeated measurements" and is best expressed as a CV (%).
  - Limits of agreement are "the 95% likely range of change of an individual's measurements between 2 trials".
  - Systematic changes in the mean (learning, motivation or **fatigue**) must be separated from within-subject variation.
  - Reliability is used for "decision-making when monitoring individuals". — [PubMed 10907753](https://pubmed.ncbi.nlm.nih.gov/10907753/)
- **[FACT]** Helms 2016: 1RM "can be suppressed by fatigue from previous training mesocycles", and day-to-day fluctuations come from sleep, nutrition and life stress (Benefits section). — [PMC4961270](https://pmc.ncbi.nlm.nih.gov/articles/PMC4961270/)

### Inferences
- **[INFERENCE] Noise budget for an app-derived e1RM.** Logged e1RM differs from a lab 1RM in two ways:
  1. It is not a true max, so it carries the RIR error: random SD about 1.45 reps, roughly 5% with Epley.
  2. Weight increments are coarse (e.g. 2.5 kg).

  Its session-to-session noise should therefore be **at least** the 1RM CV (about 3–5%) and plausibly 5–7%.
  - In Hopkins' framework, a change between two measurements has SD = √2 × TE. With CV 4.2%, the SD of a two-session difference is about 5.9%.
  - With CV 3.3% (trained), it is about 4.7%.
- **[INFERENCE] Proposed threshold for the view.** Let `Δ = e1RM_curr / e1RM_ref − 1`.
  - `Δ ≥ −5%` → normal variation / recovered.
  - `−10% < Δ < −5%` → possible incomplete recovery (flag; needs a corroborating signal such as a short inter-session interval, high previous-session volume or RPE 10 sets).
  - `Δ ≤ −10%` → not recovered.

  The −5% bound is about 1 × the two-session difference SD (√2 × 4.2% CV). The −10% bound is about 1.7–2 × that SD, roughly the 95% limits of agreement.
- **[INFERENCE] Better reference than the previous session.** Use `e1RM_ref` = the median (or mean) of the last 3–5 sessions of the same exercise within about 14–28 days. Marzagao assumed strength is stable within 14 days. A rolling reference reduces the √2 penalty of single-session comparisons.
- **[INFERENCE] Personalise when data allow.** Once a user has ≥5 sessions of an exercise, compute the individual CV as the SD of log(e1RM) over a stable window and set the flag at about −2 × CV × √(1 + 1/n). This mirrors Hopkins' recommendation to use the typical error for decision-making about individuals.
- **[INFERENCE]** Also require that both sessions have comparable rep ranges (e.g. both `reps + RIR ≤ 10`). Systematic bias of the equation differs by rep range (e.g. Epley vs Brzycki diverge above 10 reps).

### Gaps
- **No opened source gives an empirical "% strength decrement = not recovered" cut-off** for a training-log metric. Recovery studies (§4) use statistical return-to-baseline within groups, not individual thresholds.
- The SWC convention (0.2 × between-subject SD) was not read in an opened source.
- Test-retest CV of RIR-adjusted e1RM computed from training sets (as opposed to a formal 1RM test) was not found. The PubMed 36135029 study on RIR reliability for load prescription surfaced in search but was **chưa kiểm chứng**.

---

## 4. Velocity loss / rep-performance decrements as recovery or readiness markers

### Takeaway
Lab studies (Spanish VBT group) use movement velocity against fixed loads and countermovement-jump (CMJ) height as recovery markers. They show that sets taken to failure delay neuromuscular recovery to about 24–48 h, while half-effort sets recover within about 6 h (CMJ). An app without velocity sensors can only proxy this with e1RM or reps at a fixed load. A within-session rep drop at the same weight is a usable "near-failure" signal (Marzagao).

### Cited Findings
- **[FACT]** Morán-Navarro R, Pérez CE, Mora-Rodríguez R, de la Cruz-Sánchez E, González-Badillo JJ, Sánchez-Medina L, Pallarés JG (2017). *Time course of recovery following resistance training leading or not to failure*. Eur J Appl Physiol 117(12):2387–2399. doi:10.1007/s00421-017-3725-7. PubMed 28965198. Population: 10 resistance-trained men; bench press and full squat; protocols 3×5(10), 6×5(10) and 3×10(10); measured from −12 h to +72 h. Abstract:
  - Markers were CMJ height and velocity against the load that elicited 1 m·s⁻¹ (V1) and against 75% 1RM.
  - Failure, 3×10(10), caused a larger acute decline than equal volume without failure.
  - Recovery from the non-failure protocols was "significantly faster between 24 and 48 h".
  - CK and hormones indicate "training to failure slows down recovery up to 24–48 h". — [PubMed 28965198](https://pubmed.ncbi.nlm.nih.gov/28965198/)
- **[FACT]** González-Badillo JJ, Rodríguez-Rosell D, Sánchez-Medina L, Ribas J, López-López C, Mora-Custodio R, Yañez-García JM, Pareja-Blanco F (2016). *Short-term Recovery Following Resistance Exercise Leading or not to Failure*. Int J Sports Med 37(4):295–304. doi:10.1055/s-0035-1564254. PubMed 26667923. Population: 9 males; 3×4(8) vs 3×8(8) at 80% 1RM, bench and squat. Abstract:
  - 3×8(8), to failure, gave larger reductions in repetition velocity and in velocity against the V1 load.
  - "CMJ remained reduced up to 48 h post-exercise following 3×8(8), whereas it was recovered after 6 h for 3×4(8)".
  - HRV was also reduced more after failure. — [PubMed 26667923](https://pubmed.ncbi.nlm.nih.gov/26667923/)
- **[FACT]** Zourdos 2016 (Abstract): RPE/RIR correlates inversely with average velocity (r = −0.88 experienced, −0.77 novice). This supports RPE as a non-sensor surrogate of proximity to failure. — [PubMed 26049792](https://pubmed.ncbi.nlm.nih.gov/26049792/)
- **[FACT, preprint]** Marzagao 2026 (Methods, Step 4–5):
  - A "fatigue-detected" set is a later set on the same exercise and weight in the same workout with fewer reps. Example: 10 reps at 60 kg, then 8 at 60 kg means the second set was at or near the user's limit.
  - About 43% of near-failure sets were identified only this way.
  - Only the first near-failure set per exercise per day was kept to avoid within-workout fatigue contamination. — [arXiv:2603.17495](https://arxiv.org/pdf/2603.17495)
- **[FACT]** Macarilla et al. 2022 (17 trained men): velocity-based 1RM prediction overestimated 1RM by 18.5–23.8% in squat and 6.3–8.2% in bench (Table 3). The authors advise against using submaximal velocity to predict free-weight 1RM. This is relevant only if velocity is ever added. — [PMC9465738](https://pmc.ncbi.nlm.nih.gov/articles/PMC9465738/)

### Inferences
- **[INFERENCE]** The 24–48 h recovery horizon after failure training (Morán-Navarro 2017; González-Badillo 2016) suggests the view should carry `hours_since_prev_session` and the previous session's failure exposure (count of sets with RPE ≥ 9.5, or RIR ≤ 0.5). A decrement after less than 48 h following failure sets is the expected pattern. A decrement after more than 72 h is more likely noise or other causes.
- **[INFERENCE]** Within-session rep loss at a fixed weight is a session-internal fatigue index. Examples: reps of the last working set divided by reps of the first at the same weight, or "fatigue-detected" sets. It is not a between-session recovery marker on its own. The between-session marker should be the first-working-set (or best) RIR-adjusted e1RM vs reference.
- **[INFERENCE] Sketch of the SQL view logic:**
  1. Filter `set_type = working` (exclude warm-up/drop sets), `rpe >= 7`, and `reps + (10 - rpe) <= 10`.
  2. Per set: `e1rm = CASE WHEN reps = 1 AND rpe = 10 THEN weight_kg ELSE weight_kg * (1 + (reps + (10 - rpe)) / 30.0) END`.
  3. Per (user, exercise, session): `session_e1rm = MAX(e1rm)`, or the e1RM of the first qualifying set.
  4. `LAG()` / rolling median over the previous 3–5 sessions within 28 days, giving `ref_e1rm`.
  5. `pct_change = session_e1rm / ref_e1rm - 1`. Also `hours_since_prev = EXTRACT(EPOCH FROM started_at - LAG(started_at)) / 3600`.
  6. Classify with the §3 thresholds (−5% / −10%), optionally personalised by the user's own CV.

### Gaps
- No opened study validates velocity loss or rep decrements against a ground-truth "recovered" state at the individual level. All recovery studies above report group means with small samples (n = 9–10 trained men).
- Full texts of Morán-Navarro 2017 and González-Badillo 2016 were not opened (abstract only), so exact % decrements and time points are not reported here.
- No opened source on load-velocity "readiness" warm-up tests (e.g. velocity at a fixed warm-up load as a daily readiness check). Not searched in depth because the app has no velocity data.
