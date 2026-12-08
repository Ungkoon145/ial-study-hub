# Credits and licences

IAL Revise is a free, independent revision site for Pearson Edexcel International A Level.
It has no ads and is not affiliated with or endorsed by Pearson or Physics & Maths Tutor.

| What | Where in this repository | Owner and licence |
|---|---|---|
| Flashcard quizzes (question and answer text) | `deckquiz.js` | This work by PMT Education is licensed under [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/). Wording unchanged; laid out for screens. Notes marked “IAL Revise note” are separate and our own. |
| Picture flashcards (pages of PMT flashcard sets) | `deckimg/` | PMT Education, CC BY-NC-ND 4.0, reproduced unchanged. See `deckimg/README.txt`. |
| Links to PMT notes, topic questions, solution banks | `notes.js`, `topicqs.js`, `solutions.js`, `decks.js`, `oldspec.js` | Links only. The files stay on [physicsandmathstutor.com](https://www.physicsandmathstutor.com/). |
| Links to past papers, mark schemes, examiner reports | `papers.js`, `reports.js` | Links only. The files stay on [Pearson’s website](https://qualifications.pearson.com/). |
| Grade boundaries | `boundaries.js` | Figures published by Pearson, linked to their source. |
| Exam tips, phrase cards, practical notes, topic lists | `tips.js`, `keyphrases.js`, `practicals.js`, `index.html` | Written for this site in our own words. |
| Formula display | `katex/` | [KaTeX](https://katex.org/) and mhchem, MIT licence (`katex/LICENSE.txt`). |
| Thai font | `fonts/` | Sarabun, SIL Open Font License 1.1 (`fonts/OFL-Sarabun.txt`). |
| English body font | `fonts/` | Atkinson Hyperlegible Next by the Braille Institute, SIL Open Font License 1.1 (`fonts/OFL-AtkinsonHyperlegibleNext.txt`). |

**Study room views:** the scenes and their animation are drawn by this site. The animation follows the method of the [rossark-motion-skill](https://github.com/rossark0/rossark-motion-skill) by rossark0 (MIT licence); see `MOTION.md`. The room sounds are generated live in the browser; no recordings are used.

**Blur my background (study rooms):** uses MediaPipe Selfie Segmentation by Google (Apache License 2.0), unmodified, in `vendor/mediapipe` with its licence. It runs only on the student's own device and only when they turn blur on. Where the browser has its own background blur, that is used instead.

Pearson and Edexcel are trademarks of Pearson Education Ltd. Names are used only to say where material comes from.

The PMT content is used for free, non-commercial study only. While it is included, the site must stay free with no ads, sponsorship or paid features.

**Rights holders:** to ask for a change or removal, [open an issue](https://github.com/Ungkoon145/ial-study-hub/issues).

**Camera safety check (study rooms):** uses NSFWJS by Infinite Red (MIT licence), which includes TensorFlow.js (Apache License 2.0), unmodified, in `vendor/nsfwjs` with their licences. It runs only on each student's own device in camera rooms; no picture is recorded, saved or sent.
