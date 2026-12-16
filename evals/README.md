# What LeadPilot measured

## Repeatable local benchmark

Run `npm run eval`. The [28 hand-labelled examples](cases.json) are synthetic, written separately from the classifier's training sentences. Each row contains description, industry label, staff count, role, city, hiring flag and expected score. Each of six industries and the unknown category has four examples. No model or network is involved.

| Measure | Result |
| --- | --- |
| Naive Bayes industry matches, including four correct abstentions | 26/28 (92.9%) |
| Exact scores using the predicted industry | 26/28 (92.9%) |
| Exact scores given the labelled industry | 28/28 (100%) |

Both errors added 30 points. Logistics software scored 100 instead of 70. Cargo insurance scored 69 instead of 39. Industry keywords can describe buyers instead of the seller. The rule check isolates arithmetic from that classification error.

CI fails below 75% industry accuracy, 85% exact scores or 100% rule agreement, and rejects duplicate descriptions or fewer than 28 cases. These are regression thresholds for this small dataset.

## Live check on 16 December 2026

[Six company results](results.json) include every attempt. Each website triggered an uncached native read_source call. All six drafts contained a phrase found on the cited page. The language model returned the expected industry for 4/6. It labelled Flexport as Logistics instead of Freight and IKEA as Finance instead of Retail. The deployed combination matched 6/6. The local classifier takes precedence when confident, so this run cannot establish that tool use improved classification.

Run `npm run eval:live` to replace the snapshot. This calls the public Worker six times, consumes inference allowance and never sends mail or writes to a CRM. The script compares the draft with returned source excerpts, without independently fetching the website again. Retrieval errors count against the six attempts. Cached choices are reported separately. The check exits unsuccessfully on request errors, zero fresh tool selections or zero supported drafts.

This is a small convenience sample. Categories overlap, websites change and literal matching cannot establish that every claim is true. No reply rate, lead conversion or sales lift was measured.
