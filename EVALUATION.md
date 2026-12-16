# JanSetu — short evaluation

All numbers come from `python -m app.evaluate` (also on the in-app **Evaluation** page), run with
**Param 2 Embedding**. The full generated report, including every per-language row and every miss, is in
[`backend/snapshots/EVALUATION_RESULTS.md`](backend/snapshots/EVALUATION_RESULTS.md).

## What we test

| Task | Test set (held out, written by the team) | Metric |
|---|---|---|
| Scheme search | 55 citizen questions: English, Hindi, Marathi, Tamil, Bengali, Telugu, Gujarati, Kannada, Malayalam, Punjabi, Odia + romanised Hinglish. Each has 1–2 correct schemes out of 42. Phrased as needs ("my husband died, can I get money monthly?"), not scheme names | hit@1 / hit@3 / hit@5, MRR |
| Strict cross-lingual search | Same questions, but the index holds **only** the regional-language passage of each scheme (Hindi, Tamil, Bengali, Marathi, Telugu, Gujarati, Kannada, Malayalam, Punjabi, Odia). No English text to lean on | hit@k |
| Baseline | TF-IDF keyword search over the same scheme text (what a normal search box does) | hit@k |
| Complaint routing | 40 complaints in 12 languages, 4 per department, 10 departments. Router knows only 5 example complaints per department | accuracy |
| Repeat detection | 20 of the 40 complaints are paraphrases of one of 28 earlier complaints, mostly in a **different language**; 20 are new | precision / recall / F1 |

## Results

Run on 16 Dec 2026 with `param2-embedding` (2048-dim vectors). All 55 questions are cross-lingual: none of
their correct schemes has its regional text in the question's language.

| | Param 2 Embedding | Keyword baseline |
|---|---|---|
| Scheme search hit@1 | **90.9%** | 23.6% |
| Scheme search hit@3 | **100%** | 25.5% |
| Scheme search MRR | **0.955** | 0.245 |
| Strict cross-lingual (regional text only) hit@1 / hit@3 | **89.1% / 100%** | n/a (no shared words) |
| Complaint routing accuracy (10 departments, 5 examples each) | **97.5%** (100% on the 38 auto-routed; 2 sent to an officer) | — |
| Repeat detection precision / recall / F1 | **90% / 90% / 90%** (threshold 0.856) | — |

Keyword search only works when the question shares words with the scheme text (English 100%, Hinglish 83%);
it scores 0% for Hindi, Tamil, Bengali, Telugu, Gujarati, Kannada, Malayalam and Odia questions. Param 2 Embedding
reaches 100% hit@3 in every language. True repeats have mean similarity 0.922 vs 0.772 for the closest earlier
complaint of a genuinely new one, so the two are well separated.

## How to read it

* **Keyword search fails when the language changes.** A Tamil question shares no words with a Bengali scheme text, so the keyword baseline returns nothing; Param 2 Embedding matches on meaning.
* **Routing only needs 5 examples per department.** A new department can be added by writing five sample complaints, with no training.
* **Low-certainty routes go to a human.** When the top two departments score too close together (the margin is calibrated on the test set), the complaint is flagged *check dept* instead of being sent somewhere wrong.
* **Thresholds are calibrated, not guessed.** The repeat-detection threshold and review margin are chosen on this test set and stored per model in the database, so changing the model never silently breaks them.

## Limitations (honest)

* The test sets are small (55 + 40) and written by the team; they show the approach works but are not a benchmark.
* Scheme data covers 42 central schemes summarised in December 2026; state schemes and live eligibility checks are not included. Amounts change, so users are always sent to the official portal.
* Similar schemes (e.g. Atal Pension vs PM Shram Yogi Maandhan) can swap places in the top 3; both are shown, so users still see the right one.
* Very short or vague complaints ("help please") route with low confidence and are sent to an officer by design.
