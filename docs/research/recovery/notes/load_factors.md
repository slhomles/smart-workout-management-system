# Session load factors and recovery time after resistance training (proximity to failure, volume, load intensity, eccentric/novelty, session-load metrics)

Scope: how per-session variables change the time for a muscle group to return to baseline performance, and whether the app's current formula
`fatigue = 10 × effective_sets × RPE/8 + min(volume_kg/200, 20)` (capped at 100), `recovery_hours = base_hours × (0.5 + fatigue/100)`
is supported by the literature.

Conventions in these notes:
- "Fact" bullets in *Cited Findings* hold only numbers read in an opened source (full text, or the abstract record when stated). Locator and population are given in brackets.
- Items marked **(chưa kiểm chứng)** come from search snippets or secondary mentions only. Their numbers must NOT be used.
- *Inferences* are my own reasoning and are not claims from the sources.
- Notation S×R(P) = sets × reps done (max reps possible at that load). For example, 3×5(10) means 3 sets of 5 reps with a load that allows 10, so about 5 RIR (≈ RPE 5). "Failure" means RIR 0 (≈ RPE 10).

---

## Q1. Training to failure vs leaving reps in reserve: how much longer is recovery?

### Takeaway
Going to failure, especially with many reps per set, clearly lengthens neuromuscular recovery even when total volume is matched. In Morán-Navarro 2017 (trained men, 75% 1RM), velocity against the V1 load came back by 6 h after 3×5(10) but only by about 48 h (BP/SQ V1 MPV fully by 72 h) after 3×10(10). CMJ came back by 6 h after the non-failure protocols but only by 72 h after the failure protocol. In Refalo 2023 (trained men and women, bench press, 6 sets at 75% 1RM), 3 RIR was back to baseline at 24 h, while 1 RIR and failure were still about 3% down at 24 h. All conditions had recovered by 48 h. The dose-response with RIR looks steep near 0–1 RIR. No source gives a validated "hours per RPE point" multiplier.

### Cited Findings
- **Morán-Navarro R, Pérez CE, Mora-Rodríguez R, et al., Pallarés JG (2017). "Time course of recovery following resistance training leading or not to failure." *Eur J Appl Physiol* 117:2387–2399. DOI [10.1007/s00421-017-3725-7](https://www.doi.org/10.1007/s00421-017-3725-7); PubMed [28965198](https://pubmed.ncbi.nlm.nih.gov/28965198/).** Population: n = 10 resistance-trained men. Protocols: 3×5(10), 6×5(10) and 3×10(10) at 75% 1RM in bench press (BP) and full squat (SQ). Measured from −12 h to +72 h. (Full text read via [author PDF](https://paulogentil.com/pdf/Time%20course%20of%20recovery%20following%20resistance%20training%20leading%20or%20not%20to%20failure.pdf).)
  - Training to failure in every set [3×10(10)], even against the same total volume [6×5(10)], gave a significantly larger acute drop in CMJ and in velocity against the V1 and 75% 1RM loads in both BP and SQ. Recovery from 3×5(10) and 6×5(10) was significantly faster between 24 and 48 h. [Abstract]
  - V1-load velocity in BP and SQ "was already recovered at Post 6 h after 3×5(10)", but "initial neuromuscular performance was not fully restored until Post 48 h following the 3×10(10) protocol." [Discussion]
  - CMJ height "did not return to pre-exercise values until Post 72 h following 3×10(10), whereas for 3×5(10) and 6×5(10) initial CMJ performance was already recovered at Post 6 h." [Discussion]
  - MPV against the V1 load "was not fully recovered until 72 h following the 3×10(10) protocol, coinciding with the time at which CK returned to basal levels." [Discussion]
  - CK was significantly higher after 3×10(10) than after both non-failure protocols at 6 h and 24 h (ES = 0.64–1.59). CK did not differ between 3×5(10) and 6×5(10) at any time point. Only 3×10(10) still had elevated CK at 48 h vs baseline. [Results, "Serum creatine kinase"; Fig. 4a]
  - Exact % decrements by time point are shown only in figures (Fig. 2–3). I did not extract numeric values from them.
- **Pareja-Blanco F, Rodríguez-Rosell D, Sánchez-Medina L, et al. (2017). "Acute and delayed response to resistance exercise leading or not leading to muscle failure." *Clin Physiol Funct Imaging* 37(6):630–639. DOI 10.1111/cpf.12348; PubMed [26970332](https://pubmed.ncbi.nlm.nih.gov/26970332/).** Population: n = 10 men (training status not given in the abstract record). Protocol: 3×6 vs 3×12 at 70% 1RM, BP and SQ. (Abstract only, via Europe PMC.)
  - Within-set velocity loss was 65% vs 26% (BP) and 44% vs 20% (SQ) for 3×12 vs 3×6. 3×12 reduced V1-load velocity for longer and lowered CMJ height up to 48 h. It also raised cortisol, prolactin and CK more. [Abstract]
- **Pareja-Blanco F, Rodríguez-Rosell D, Aagaard P, et al., González-Badillo JJ (2020). "Time Course of Recovery From Resistance Exercise With Different Set Configurations." *J Strength Cond Res* 34(10):2867–2876. DOI 10.1519/jsc.0000000000002756; PubMed [30036284](https://pubmed.ncbi.nlm.nih.gov/30036284/).** Population: n = 10 men. Design: 10 protocols of 3 sets with R(P) = 6(12), 12(12), 5(10), 10(10), 4(8), 8(8), 3(6), 6(6), 2(4), 4(4), 5 min rest, BP and SQ, followed to 48 h. (Abstract only.)
  - Failure protocols, "especially those in which the number of repetitions performed was high", produced larger drops in mechanical function that stayed reduced up to 48 h, plus larger rises in GH, IGF-1, prolactin and CK. [Abstract]
- **Refalo MC, Helms ER, Hamilton DL, Fyfe JJ (2023). "Influence of Resistance Training Proximity-to-Failure, Determined by Repetitions-in-Reserve, on Neuromuscular Fatigue in Resistance-Trained Males and Females." *Sports Med Open* 9:10. DOI 10.1186/s40798-023-00554-y; [PMC9908800](https://pmc.ncbi.nlm.nih.gov/articles/PMC9908800).** Population: n = 24 resistance-trained (12 M, 12 F, ≥3 y experience). Protocol: bench press, 6 sets at 75% 1RM, crossover FAIL vs 1-RIR vs 3-RIR. Tested at 4 min, 24 h and 48 h. (Full text read.)
  - Velocity change from pre at a fixed load: 4 min FAIL −25%, 1-RIR −13%, 3-RIR −8%. 24 h FAIL −3%, 1-RIR −3%, 3-RIR +2%. [Abstract; Table 3]
  - Between conditions at 24 h: FAIL vs 3-RIR ES = 0.90 (95% CI 0.47–1.32). 1-RIR vs 3-RIR ES = 1.02 (0.40–1.64). No significant differences at 48 h. [Results, "Recovery Time Course"]
  - Muscle soreness at 24 h: FAIL > 1-RIR (ES 0.79) and FAIL > 3-RIR (ES 1.16). At 48 h, FAIL > 3-RIR (ES 0.90). Perceived recovery at 48 h: 3-RIR > FAIL (ES 1.02) and 3-RIR > 1-RIR (ES 0.66). [Results; Fig. 8]
  - The authors report "evidence for a linear relationship between proximity-to-failure and acute neuromuscular fatigue". They state that 48 h was likely enough for neuromuscular function to return to baseline in all conditions. [Abstract; Discussion]
  - Total reps were similar across conditions (males 44/49/45, females 59/65/64 for 3-RIR/1-RIR/FAIL). The RIR effect is therefore not just a volume effect. [Table 2]
- **Vieira JG, Sardeli AV, Dias MR, et al., Vianna J (2022). "Effects of Resistance Training to Muscle Failure on Acute Fatigue: A Systematic Review and Meta-Analysis." *Sports Med* 52(5):1103–1125. DOI [10.1007/s40279-021-01602-x](https://doi.org/10.1007/s40279-021-01602-x); PubMed [34881412](https://pubmed.ncbi.nlm.nih.gov/34881412/).** (Abstract only, via Europe PMC. The full text returned 403/paywall.) 20 studies in the systematic review, 12 in the meta-analysis.
  - Failure (RTF) vs non-failure (RTNF), pooled: biomechanical properties SMD −0.96 (95% CI −1.43 to −0.49). Metabolic (lactate) RMD +4.48 mmol·L⁻¹ (3.19–5.78). Muscle damage SMD 0.76 (0.31–1.21). CK at 48 h SMD 0.86 (0.33–1.42). Ammonia RMD +44.66 µmol·L⁻¹ (32.27–57.05). RPE SMD 1.93 (0.87–3.00). Heterogeneity I² = 83.72%. [Abstract]
  - The abstract also lists subgroup p-values: training status p = 0.92, timepoint p = 0.89, load p = 0.10, volume p = 0.12. From the abstract record I could not confirm which pooled outcome these belong to. Treat as "no significant moderator found" only.
  - Per-time-point (24/48/72 h) pooled decrements are not in the abstract. **(chưa kiểm chứng: full-text tables.)**

### Inferences
- The biggest step in recovery cost lies between moderate proximity (≈3+ RIR, RPE ≤ 7) and RIR 0–1 (RPE 9–10). It is not spread evenly over RPE 5–10. In Morán-Navarro, ~5 RIR recovered within 6 h and failure needed 48–72 h. In Refalo, 3 RIR was fully back at 24 h and 1 RIR/FAIL were not. Refalo calls the acute relationship "linear", but recovery at 24 h groups 1-RIR with FAIL. For time-to-baseline, a convex or step function of RPE fits better than the app's linear `RPE/8`.
- High reps per set taken to failure (12(12), 3×10(10), 3×12 at 70%) cost more than low-rep failure sets (4(4), 6(6)) (Pareja-Blanco 2020, abstract). So "RPE 10" is not one fixed fatigue level: failure with long sets is worse.
- Rough time-to-baseline for the most sensitive neuromuscular markers in these studies is about 6–24 h for ≥3 RIR, about 24–48 h for 1 RIR, and 48–72 h for failure with ≥10 reps per set. These ranges are read across different studies, exercises and outcomes. They are not a pooled estimate.

### Gaps
- No source gives a validated per-RPE-point multiplier on recovery hours.
- Vieira 2022 per-time-point pooled values (24/48/72 h) were not readable (paywall).
- Morán-Navarro and Pareja-Blanco 2020 % decrements at 24/48/72 h appear only in figures. I report times to baseline, not % values.
- Samples are small (n = 10–24), mostly men, and mostly bench press and squat. Data for small/isolation muscle groups are lacking.

---

## Q2. Volume: do more sets per muscle prolong recovery, and is the relationship linear?

### Takeaway
When sets stop well short of failure, doubling sets (3→6) did not measurably slow mechanical recovery or raise CK (Morán-Navarro 2017). When sets go to failure, one older study found no recovery difference between 3 and 7 sets (McLester 2003). Higher total reps (8×10 vs 8×3) left isometric strength impaired at 72 h (Bartolomei 2017), but that design confounds volume with load. The literature does not support a linear "hours per set" multiplier. Proximity to failure and reps per set dominate set count.

### Cited Findings
- **Morán-Navarro 2017** (see Q1; n = 10 trained men): 3×5(10) vs 6×5(10) (twice the sets and reps, same ~5 RIR). Both recovered V1-load velocity and CMJ by 6 h. CK did not differ between them at any time point. [Discussion; Results "Serum creatine kinase"] Higher total work (6×5 and 3×10) kept testosterone above baseline longer. [Discussion] — [PubMed 28965198](https://pubmed.ncbi.nlm.nih.gov/28965198/)
- **McLester JR, Bishop PA, Smith J, et al. (2003). "A series of studies—a practical protocol for testing muscular endurance recovery." *J Strength Cond Res* 17(2):259–273. DOI 10.1519/1533-4287(2003)017<0259:asospp>2.0.co;2; PubMed [12741861](https://pubmed.ncbi.nlm.nih.gov/12741861/).** Population: 10 young men (3 sets to failure), 10 young men (7 sets to failure), 10 older men aged 50–65 (3 sets). Outcome: reps to failure at 24/48/72/96 h. (Abstract only.)
  - Performance was down in all groups at 24 h and back to baseline by 48 h. At 72 h the young 3-set group exceeded baseline (11.2 ± 2.3 vs 10.2 ± 1.4 reps, p = 0.022). Intersubject variability was large. [Abstract] A search snippet said there was no significant 3-set vs 7-set difference at any time **(chưa kiểm chứng: not stated in the abstract summary I read)**.
- **Bartolomei S, Sadres E, Church DD, et al., Hoffman JR (2017). "Comparison of the recovery response from high-intensity and high-volume resistance exercise in trained men." *Eur J Appl Physiol* 117(7):1287–1298. DOI 10.1007/s00421-017-3598-9; PubMed [28447186](https://pubmed.ncbi.nlm.nih.gov/28447186/).** Population: n = 12 resistance-trained men. Protocols: high-volume (HV) 8×10 vs high-intensity (HI) 8×3. (Abstract only. Exact %1RM not read.)
  - HV caused greater loss of CMJ power (p < 0.001) and peak torque at 30 min (isokinetic p = 0.003, isometric p = 0.008). Isometric strength was still impaired at 72 h only after HV. Damage markers rose after both protocols. Cortisol and IL-6 rose only after HV. [Abstract]
- **Pareja-Blanco 2020 JSCR** (Q1): within failure protocols, more reps per set (12(12), 10(10)) gave larger and longer-lasting (≤48 h) drops than fewer reps per set. [Abstract] — [PubMed 30036284](https://pubmed.ncbi.nlm.nih.gov/30036284/)

### Inferences
- At low effort, extra sets add little recovery cost (Morán-Navarro 3 vs 6 sets at ~5 RIR). This suggests that volume and proximity interact rather than add. A product like `sets × RPE` overstates the cost of many easy sets.
- The app's volume term (`volume_kg/200`) is in absolute kg. The studies scale load relative to the individual (%1RM). A stronger user doing the same relative session would get a larger fatigue score. I found no evidence for that. (Inference.)
- Diminishing returns is plausible: for example, McLester found no sign that 7 sets to failure recovered more slowly than 3. But that is one small, older endurance-outcome study. The evidence is not strong enough to fit a curve.

### Gaps
- I found no study that varies sets per muscle (e.g., 3 vs 6 vs 9+) at a fixed RIR and tracks strength to 72 h. A per-set multiplier cannot be derived from what I read.
- Bartolomei's exact loads and per-time-point values were not read (abstract only).

---

## Q3. Load intensity: heavy vs moderate vs light loads (to the same effort)

### Takeaway
At the same within-set velocity loss, a lighter load (60% 1RM, more reps per set) caused more fatigue and slower recovery than a heavier load (80% 1RM) (Pareja-Blanco 2019). In contrast, at matched concentric work, a heavy 5RM session needed more recovery than a power session at 50% of those loads (Helland 2020). So "heavier = longer recovery" is not consistent. What matters is the effort/reps-per-set structure, not %1RM or tonnage alone. The Vieira 2022 meta-analysis found no significant load moderator (p = 0.10, abstract).

### Cited Findings
- **Pareja-Blanco F, et al. (2019). "Time Course of Recovery Following Resistance Exercise with Different Loading Magnitudes and Velocity Loss in the Set." *Sports (Basel)* 7(3):59. DOI [10.3390/sports7030059](https://www.doi.org/10.3390/SPORTS7030059); [PMC6473797](https://pmc.ncbi.nlm.nih.gov/articles/PMC6473797).** Population: n = 17 physically active men (2.8 ± 1.1 y RT experience, not strength athletes). Protocols: full squat, 3 sets, 4 min rest, at 60% or 80% 1RM with 20% or 40% velocity-loss cut-off. Mean reps per set: 60-20 = 7.1, 60-40 = 12.0, 80-20 = 3.2, 80-40 = 5.4 [Table 1]. (Full text read.)
  - CMJ (% of pre) at 24 h / 48 h: 60-20 93.1 / 95.2. 60-40 92.9 / 93.4. 80-20 95.5 / 100.6. 80-40 96.4 / 99.9. [Table 3]
  - V1-load velocity (% of pre) at 24 h / 48 h: 60-20 92.2 / 95.5. 60-40 92.6 / 93.0. 80-20 95.9 / 100.8. 80-40 89.2 / 95.9. [Table 3]
  - Immediately post, V1-load velocity: 60-40 67.4% vs 77–81% for the others. [Table 3]
  - Only 80-20 had all measures back to about 100% by 48 h. 60-40 was still 93–98% at 48 h. Authors: greater velocity loss (40%) and lower load (60% 1RM) caused greater fatigue and slower recovery. [Abstract; Table 3]
- **Helland C, Midttun M, Saeland F, et al., Paulsen G (2020). "A strength-oriented exercise session required more recovery time than a power-oriented exercise session with equal work." *PeerJ* 8:e10044. DOI 10.7717/peerj.10044; [PMC7532781](https://pmc.ncbi.nlm.nih.gov/articles/PMC7532781/).** Population: n = 16 resistance-trained (8 M, 8 F). Protocols: crossover, strength session 5×5RM vs power session at 50% of those loads, matched concentric work. (Full text read.)
  - Power measures (CMJ/SJ height, sprint) were back to baseline between 24 and 48 h after both sessions. After the strength session, impairments in CMJ peak forces, SJ RFDmax and squat peak power were still present at 48 h. [Abstract; Results]
  - Strength minus power at 24 h / 48 h: squat peak power −9.1% / −8.8%, SJ RFDmax −11.3% / −10.5% (small effects). [Table 4]
  - Session RPE (0–100): power 50 ± 13 vs strength 71 ± 15. [Results; Table 4]
  - Estimated 1RM changes at 48 h were small for both sessions (squat −1.3% power, −2.5% strength). [Table 3]
- **Vieira 2022** (Q1): the "load" subgroup p = 0.10 in the abstract (outcome unclear). — [PubMed 34881412](https://pubmed.ncbi.nlm.nih.gov/34881412/)
- A preliminary bench-press study (n = 5 trained men) reported more neuromuscular fatigue after low than after high loads near failure ([PMC11503448](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11503448/)) **(chưa kiểm chứng: seen only as a search title/snippet)**.

### Inferences
- In the app's inputs, "average RPE plus reps per set" is a better proxy for this effect than %1RM or tonnage. Light loads taken close to failure (many reps) should not be treated as lower fatigue.
- `volume_kg` (reps × kg) rewards heavy loads. In Pareja-Blanco 2019, the slowest-recovering protocol (60-40) had the lighter load but more reps. Its tonnage was about 60 × 12.0 = 720 vs 80 × 5.4 = 432 (in %1RM·reps per set, my arithmetic). Tonnage happened to rank it correctly here. In Helland, work was matched yet recovery differed. Tonnage is therefore an unreliable sole driver.

### Gaps
- No study I opened gives a recovery multiplier by %1RM band at matched RIR. The evidence is conflicting and does not support a %1RM multiplier.

---

## Q4. Eccentric emphasis, novel exercise and muscle damage

### Takeaway
Novelty, meaning an unaccustomed exercise or muscle group, changes recovery more than any RPE or volume tweak. In untrained-for-the-movement men, the same leg session cost about 22% of MVC at 24 and 48 h in week 1, but only about 2–6% by week 3 (5th session) and week 10 (Damas 2016). Severe eccentric damage can take more than a week (Paulsen 2012). One prior bout gives large protection for about a week or more (Proske & Morgan 2001, repeated-bout effect). The literature supports a separate "novelty/damage" factor that decays over the first few sessions. It does not support a precise eccentric-tempo multiplier for normal gym sets.

### Cited Findings
- **Damas F, Phillips SM, Libardi CA, et al. (2016). "Resistance training-induced changes in integrated myofibrillar protein synthesis are related to hypertrophy only after attenuation of muscle damage." *J Physiol* 594(18):5209–5222. [PMC5023708](https://pmc.ncbi.nlm.nih.gov/articles/PMC5023708); PubMed [27219125](https://pubmed.ncbi.nlm.nih.gov/27219125/).** Population: n = 10 young men with prior lower-limb RT but none for ≥6 months. Protocol: leg press + leg extension, 3 sets × 9–12RM each to volitional fatigue, 90 s rest, twice a week for 10 weeks. (Full text read.)
  - MVC (% baseline) at 24 h / 48 h: week 1 77.8 / 77.9. Week 3 96.7 / 98.2. Week 10 94.4 / 97.7. [Table 1]
  - Soreness (VAS 0–100 mm) at 24 h / 48 h: week 1 40 / 61. Week 3 10 / 8. Week 10 8 / 8. [Table 1]
  - CK at 48 h: week 1 416 U/L (baseline 119). Week 3 226 (baseline 132). Week 10 110 (baseline 107). [Table 1]
  - Z-band streaming (% of fibres) was higher in week 1 than in weeks 3 and 10. [Results; Fig. 6 (numbers shown only graphically)]
- **Paulsen G, Mikkelsen UR, Raastad T, Peake JM (2012). "Leucocytes, cytokines and satellite cells: what role do they play in muscle damage and regeneration following eccentric exercise?" *Exerc Immunol Rev* 18:42–97. PubMed [22876722](https://pubmed.ncbi.nlm.nih.gov/22876722/).** (Abstract only.) Extreme eccentric protocols cause severe damage with "prolonged recovery (> 1 week)". Regular athletic-type training causes mild damage with recovery "within a few days". The abstract gives no numeric force-loss criteria. A mild/moderate/severe force-loss classification is commonly attributed to this review **(chưa kiểm chứng: thresholds not read)**.
- **Proske U, Morgan DL (2001). "Muscle damage from eccentric exercise: mechanism, mechanical signs, adaptation and clinical applications." *J Physiol* 537(2):333–345. DOI 10.1111/j.1469-7793.2001.00333.x; PubMed [11731568](https://pubmed.ncbi.nlm.nih.gov/11731568/).** (Abstract only.) A second eccentric bout a week after the first produces much less damage (repeated-bout effect). [Abstract]
- Sayers & Clarkson 2001: 192 subjects with 57% MVC loss after eccentric exercise, and recovery in a >70%-loss subgroup took 33–47 days **(chưa kiểm chứng: search snippet only, numbers not used)**.

### Inferences
- A practical app could apply a novelty multiplier when a muscle has not been trained for a long time (Damas: ≥6 months break) or when an exercise is new. The multiplier would decay to about 1.0 within the first 3–5 sessions or about 2–3 weeks (Damas week 3 was already near week 10). The ratio of MVC loss (≈22% vs ≈2–6%) suggests the novelty effect is several-fold larger than the RIR effect in trained lifters. These are not the same outcome or population, so this is an inference, not a measured multiplier.
- For eccentric-emphasis tempo in normal gym sets, I found no opened source that gives a recovery multiplier.

### Gaps
- No opened source quantifies the extra recovery from slow eccentrics or eccentric-overload sets within a normal resistance session.
- The time window over which the repeated-bout protection fades (and so when "novelty" returns) was not quantified in the sources I read. A snippet mentioned 2 weeks yes / 3 weeks no for low-intensity eccentrics (PubMed 21611825) **(chưa kiểm chứng)**.

---

## Q5. Validated session-load metrics (session-RPE × duration, tonnage) linked to recovery time

### Takeaway
I found no opened study that validates session-RPE × duration or tonnage as a predictor of hours-to-recovery after resistance training. These metrics are used to quantify internal/external load, not recovery time. Indirectly, sessions with higher sRPE needed longer recovery in Helland 2020, and failure raised RPE (SMD 1.93) along with fatigue markers in Vieira 2022. Tonnage did not explain recovery differences when work was matched (Helland 2020).

### Cited Findings
- Helland 2020: sRPE 71 ± 15 (strength) vs 50 ± 13 (power) at equal concentric work. The strength session needed longer recovery (impairments present at 48 h). [Results; Table 4] — [PMC7532781](https://pmc.ncbi.nlm.nih.gov/articles/PMC7532781/)
- Vieira 2022: RPE SMD 1.93 (0.87–3.00) for failure vs non-failure, alongside larger biomechanical fatigue (SMD −0.96) and CK at 48 h (SMD 0.86). [Abstract] — [PubMed 34881412](https://pubmed.ncbi.nlm.nih.gov/34881412/)
- Refalo 2023: perceived recovery at 24 and 48 h was better after 3-RIR than after 1-RIR or FAIL (ES 0.66–1.55). [Results] — [PMC9908800](https://pmc.ncbi.nlm.nih.gov/articles/PMC9908800)
- A search turned up resistance-training monitoring reviews (e.g., "Training Monitoring for Resistance Exercise: Theory and Applications", PubMed [26780346](https://pubmed.ncbi.nlm.nih.gov/26780346/)) and sRPE vs volume-load studies. I did not open them, and none tested next-day recovery prediction **(chưa kiểm chứng)**.

### Inferences
- An app has no validated session-load → hours equation to copy. Any coefficient will be a design choice and should be labelled as a heuristic in the thesis.

### Gaps
- No validated sRPE × duration or tonnage → recovery-time model for resistance training was found.

---

## Q6 (assessment). Does the literature support the app's formula shape?

### Takeaway
Only partly. The direction is right: more effort and more work mean longer recovery. But three features conflict with the data:
- The linear `effective_sets × RPE` product treats 6 easy sets the same as 3 sets to failure, while the data show very different recovery.
- The absolute-kg tonnage term has no support.
- The 0.5–1.5× range is narrower than the observed spread, from about 6 h to 72 h for neuromuscular markers.

No study gives validated multipliers, so any replacement is a heuristic.

### Cited Findings
- Same volume, different proximity: 6×5(10) vs 3×10(10) at 75% 1RM. CMJ was back at 6 h vs 72 h, and V1 velocity at 6 h vs 48–72 h. [Morán-Navarro 2017, Discussion] — [PubMed 28965198](https://pubmed.ncbi.nlm.nih.gov/28965198/)
- Same proximity, double sets: 3×5(10) vs 6×5(10). Both were back at 6 h, with no CK difference. [Morán-Navarro 2017] — same source
- At 24 h, 1-RIR was no better than FAIL (both −3% velocity) and both were worse than 3-RIR (+2%). All had recovered at 48 h. [Refalo 2023, Abstract/Table 3] — [PMC9908800](https://pmc.ncbi.nlm.nih.gov/articles/PMC9908800)

### Inferences
- Worked example of the current formula, ignoring the volume term, which is equal for matched-volume protocols:
  - 3×5(10) at RPE ≈ 5: 10·3·5/8 = 18.75, multiplier 0.69.
  - 6×5(10) at RPE ≈ 5: 37.5, multiplier 0.875.
  - 3×10(10) at RPE 10: 10·3·10/8 = 37.5, multiplier 0.875.

  The formula rates the last two the same, while Morán-Navarro found the failure protocol needed about 48–66 h more for CMJ. It also gives the 6-set easy session about 27% more recovery than the 3-set one, while no difference was seen.
- A shape more consistent with the evidence (heuristic, not validated):
  1. Make proximity to failure the main driver with a convex/step form. For example, factor ≈ 1.0 at RPE ≤ 7 (≥3 RIR), rising at RPE 8–9 and steepest at RPE 9.5–10. Use reps per set as an amplifier when RPE ≥ 9 (long sets to failure are worst).
  2. Use effective sets with diminishing returns (e.g., log or square-root), weighted by proximity, instead of multiplying sets by RPE linearly.
  3. Drop or relativize `volume_kg`, for example tonnage relative to the user's own rolling average for that muscle, because absolute kg is not linked to recovery in the studies.
  4. Add a novelty/detraining factor, the largest single effect found. It should apply on the first sessions after a long break or with a new exercise, and decay over about 3–5 sessions.
  5. Widen or re-anchor the range. In trained lifters, non-failure sessions recovered in about 6–24 h, and failure sessions with long sets in about 48–72 h. Unaccustomed sessions can exceed 48 h (Damas: MVC still about 22% down at 48 h).
- The thesis should state plainly that the literature supports the ordering and approximate time bands, not specific multipliers.

### Gaps
- No primary study or meta-analysis provides a per-muscle-group recovery equation combining RPE, sets and load.
- The evidence is drawn mainly from bench press, squat and leg press/extension in young adults, mostly men. Extending it to small muscles, older users or women is unverified (Refalo 2023 included women and found a sex difference only in the acute FAIL response).
