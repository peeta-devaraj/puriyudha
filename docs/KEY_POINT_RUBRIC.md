# Key point rubric: draft, waiting for the owner

**Status: not approved.** Claude (AI) drafted this on 25 December 2026. All 36 points have `key_points_approved: false` in `src/decks/cs-ml.json`, and the page shows every fact as "Not checked" until the owner approves them. Approving the rubric does not build a checker. That is a later step.

## What this is for

She can recognise a card from an explanation that is false. "It scores badly on old questions and brilliantly on new ones" may still point to overfitting. So facts need their own check, against points a person has approved.

| Label | When it applies |
|---|---|
| **Said** | One of the learner's own lines conveys the point, in any words or language. The line must be shown beside the label |
| **Contradicted** | A line says the opposite. The line must be shown |
| **Not said** | Nothing about it. This is a missing detail, not a mistake |
| **Not sure** | Unclear, or the check failed. Never counted as right or wrong |
| **Not checked** | The point isn't approved, or no check was run. **The only label in use today** |

- Lines she never heard (a forbidden word, or an order to her) are not evidence for anything.
- No label ever comes from her guess or its probability.
- Three points don't cover a topic. A false claim about something else stays "not checked".
- Every point can be made without the card's forbidden words.

## Decisions for you

The page linked from the card does not support three of the points. Each has a second source below. The points are correct as far as those sources go, but please choose: **accept the second source**, or change the point.

| Card | Point | Problem | Second source |
|---|---|---|---|
| Accuracy | Can mislead when one class is much more common than the other | The linked page does not say this | [Accuracy paradox](https://en.wikipedia.org/wiki/Accuracy_paradox), revision 1385232951 |
| Stack | Used for things like undo and tracking function calls | Function calls are there, undo is not | [Undo](https://en.wikipedia.org/wiki/Undo), revision 1387327627 |
| Queue | Used for things like print jobs and waiting tasks | Waiting items are there, print jobs are not | [Spooling](https://en.wikipedia.org/wiki/Spooling), revision 1326125401 |

All sources are Wikipedia pages, read as plain text on 25 December 2026. They are good enough for checking a definition, but they are not a textbook. "Source says" is a paraphrase.

## The cards

### Overfitting (`overfitting`)

Source: [Overfitting](https://en.wikipedia.org/wiki/Overfitting), revision 1390338012

| Key point | Said, for example | Contradicted, for example | Source says |
|---|---|---|---|
| Does well on data it has seen | Full marks on the old question papers | It does badly even on what it studied | Introduction: the result matches one particular set of data too closely |
| Does badly on new data | A new question comes and it goes blank | It handles new questions just as well | Introduction: it may fail to predict later observations reliably |
| Usually a model too complex for its data | Too many knobs for so few examples | It happens because the model is too basic | Introduction: more parameters than the data can justify |

### Underfitting (`underfitting`)

Source: [Overfitting](https://en.wikipedia.org/wiki/Overfitting), revision 1390338012

| Key point | Said, for example | Contradicted, for example | Source says |
|---|---|---|---|
| Does badly even on data it has seen | It gets even the practised questions wrong | It is excellent on what it studied | Underfitting: it represents its own data points inaccurately |
| Also does badly on new data | And the new ones go wrong too | It does well on anything new | Underfitting: so it also cannot predict later results well enough |
| Usually a model too simple for the pattern in the data | Drawing a straight line through a curve | The model has too many parts | Underfitting: the model is too simplistic to capture the pattern |

### Data leakage (`data_leakage`)

Source: [Leakage (machine learning)](https://en.wikipedia.org/wiki/Leakage_(machine_learning)), revision 1382562268

| Key point | Said, for example | Contradicted, for example | Source says |
|---|---|---|---|
| Information that would not be available at prediction time gets into what the model learns from | It studied with a peek at the answer sheet | It only learned from things it would really have | Introduction: training used information that is missing at prediction time |
| Scores look better during evaluation than they really are | The marks look great but they are fake | The scores come out lower than they should | Introduction: performance estimates are too optimistic |
| Performance drops when the model is used for real | It falls apart once people use it | It works even better in real use | Introduction: it seems better in evaluation than it would be in production |

### Precision (`precision`)

Source: [Precision and recall](https://en.wikipedia.org/wiki/Precision_and_recall), revision 1388539455

| Key point | Said, for example | Contradicted, for example | Source says |
|---|---|---|---|
| Looks only at the items the model marked as positive | Take just the mails it called spam | Look at every spam mail that exists | Introduction: the denominator is the retrieved items |
| Gives the share of those that really are positive | How many of those really were spam | How many of all the spam it caught | Introduction: relevant retrieved items divided by all retrieved items |
| Falls when there are more false positives | Each good mail it flags by mistake pulls it down | Flagging good mails doesn't change it | Follows from the formula: they add to the denominator only |

### Recall (`recall`)

Source: [Precision and recall](https://en.wikipedia.org/wiki/Precision_and_recall), revision 1388539455

| Key point | Said, for example | Contradicted, for example | Source says |
|---|---|---|---|
| Looks at all the items that really are positive | Start from every sick person there is | Look only at the people it flagged | Introduction: the denominator is all relevant items |
| Gives the share of those that the model found | How many of the sick people it caught | How many of the flagged people were sick | Introduction: relevant retrieved items divided by all relevant items |
| Falls when there are more false negatives | Every sick person who slips past pulls it down | People who slip past don't matter to it | Follows from the formula: each one is a relevant item that was not retrieved |

### Accuracy (`accuracy`)

Source: [Accuracy and precision](https://en.wikipedia.org/wiki/Accuracy_and_precision), revision 1389391678. Third point: [Accuracy paradox](https://en.wikipedia.org/wiki/Accuracy_paradox), revision 1385232951

| Key point | Said, for example | Contradicted, for example | Source says |
|---|---|---|---|
| Counts every prediction, both positive and negative | Yes answers and no answers both count | Only the yes answers count | In binary classification: true positives and true negatives, out of all cases |
| Gives the share of predictions that are correct | Right ones out of all it answered | It gives the number of mistakes | In multiclass classification: correct classifications divided by all classifications |
| Can mislead when one class is much more common than the other | If 99 of 100 are healthy, always saying "healthy" looks great | It is always fair, however rare one class is | **Second source.** It is a poor measure when the classes are unbalanced |

### Recursion (`recursion`)

Source: [Recursion (computer science)](https://en.wikipedia.org/wiki/Recursion_(computer_science)), revision 1390095927

| Key point | Said, for example | Contradicted, for example | Source says |
|---|---|---|---|
| A function calls itself | The code asks a copy of its own self for help | One piece of code calls a different one, and that is all | Introduction: functions that call themselves from their own code |
| Each call works on a smaller version of the problem | Each copy gets a smaller piece of the same job | Each call gets a bigger job | Introduction: the solution depends on smaller instances of the same problem |
| A base case stops the calls | When it is small enough, it just answers | It never needs a stopping point | Base case: gives a result directly and prevents endless calls |

### Loop (`loop`)

Source: [Control flow](https://en.wikipedia.org/wiki/Control_flow), revision 1393089191

| Key point | Said, for example | Contradicted, for example | Source says |
|---|---|---|---|
| The same block of code runs more than once | The same steps run many times over | The steps run a single time | Loops: the loop body is executed again after a jump back |
| A condition or a list of items decides how many times | Once for each student on the list, or until the bell rings | It is always a random number of times | Loops: once for each item of a collection, or until a condition is met |
| It never ends if the stopping condition is never reached | Forget the stop rule and it goes on forever | It always stops by itself | Loops: some may go on infinitely |

### Dynamic programming (`dynamic_programming`)

Source: [Dynamic programming](https://en.wikipedia.org/wiki/Dynamic_programming), revision 1392910662

| Key point | Said, for example | Contradicted, for example | Source says |
|---|---|---|---|
| Breaks a problem into smaller problems that overlap | The small pieces keep turning up more than once | The pieces never have anything in common | Computer science: the same smaller problems come up over and over |
| Solves each smaller problem only once | Work out each piece one time | Work each piece out fresh every time | Computer science: each smaller problem is solved a single time |
| Saves those answers and reuses them | Write the answer down and look it up later | Throw each answer away after using it | Computer science: solutions can be kept in a table |

"Breaks a problem into smaller problems" alone, without the overlap, is **Not sure** for the first point. It is equally true of recursion.

### Stack (`stack`)

Source: [Stack (abstract data type)](https://en.wikipedia.org/wiki/Stack_(abstract_data_type)), revision 1390115470. Third point, undo: [Undo](https://en.wikipedia.org/wiki/Undo), revision 1387327627

| Key point | Said, for example | Contradicted, for example | Source says |
|---|---|---|---|
| The last item added is the first one removed | The newest one comes out before the others | The oldest one comes out before the others | Introduction: last in, first out |
| Items are added and removed at the same end | You only ever touch the top | Add at the bottom, take from the top | Introduction: one end is the only place for adding and removing |
| Used for things like undo and tracking function calls | Ctrl+Z takes back your newest change | It is what a print queue uses | Compile-time memory management: the call stack. **Second source** for undo |

### Queue (`queue`)

Source: [Queue (abstract data type)](https://en.wikipedia.org/wiki/Queue_(abstract_data_type)), revision 1370002097. Third point, print jobs: [Spooling](https://en.wikipedia.org/wiki/Spooling), revision 1326125401

| Key point | Said, for example | Contradicted, for example | Source says |
|---|---|---|---|
| The first item added is the first one removed | Whoever came earliest is served earliest | The newest arrival is served before the others | Introduction: the first element added is the first one removed |
| Items are added at one end and removed at the other | Join at the back, leave from the front | Join and leave at the same end | Introduction: added at the back, removed at the front |
| Used for things like print jobs and waiting tasks | Documents waiting for the office printer | It is how undo works | Introduction: things held to be processed later. **Second source** for print jobs |

### Linked list (`linked_list`)

Source: [Linked list](https://en.wikipedia.org/wiki/Linked_list), revision 1391521104

| Key point | Said, for example | Contradicted, for example | Source says |
|---|---|---|---|
| Each item holds a reference to the next item | Each clue tells you where the next clue is | The items know nothing about each other | Introduction: each element holds data and a link to the next |
| Items do not have to sit side by side in memory | The clues can be hidden all over town | They must sit in one unbroken row | Introduction: the order is not given by where items are in memory |
| Reaching an item in the middle means walking there from the start | To reach the tenth clue you follow the nine before it | You can jump straight to any item | Introduction: access time grows with the length of the list |

## How to approve

Reply with "Approve the rubric", or list what to change by card and point. For each of the three flagged points, say whether you accept the second source. Claude then sets `key_points_approved` for those cards and records your decision here. Nothing is approved by silence.
