# JanSetu · 2-minute demo video script

**Length:** about 2:00 (roughly 290 spoken words, at a relaxed pace)
**Who speaks:** one voice is fine. To split it, Lokesh does the opening, the scheme search and the close, and Parth does the complaint desk, the dashboard and the numbers.
**Tone:** talk like you're showing a friend something you built. Don't read it like a news anchor. Small pauses are good.

> Lines in *italics* are what you **do on screen**. Plain lines are what you **say**.
> Every question and complaint below is already cached on the live site, so it answers instantly while you record.

---

### 0:00 – 0:15 · The hook
*Start on the home page, https://jansetu.duckdns.org. Don't click anything yet.*

Think about someone's grandmother in a village in Tamil Nadu. She's heard there's a government pension for people like her. But the website is in English, she doesn't know the scheme's name, and the form asks for words she's never used.

That gap, between people and the help that's already meant for them, is what we wanted to close.

### 0:15 – 0:25 · What it is
*Slowly move the mouse over the headline and the example questions.*

This is JanSetu, "people's bridge". You ask in your own language, the way you'd say it out loud, and it finds the right government scheme. It also takes complaints and sends them to the right department.

### 0:25 – 0:55 · Scheme finder (Tamil)
*Click the Tamil example, "என் வயதான தாய்க்கு மாதாந்திர ஓய்வூதியம் வேண்டும்".*

Here's a question in Tamil: "My elderly mother needs a monthly pension."

*Results appear. Point at the top result, then at the "cross-lingual match" tag on the second.*

The old-age and widow pension schemes come straight up. Look at this one: the passage it matched is in **Telugu**. Nobody translated anything. Param 2 Embedding understands that a Tamil question and a Telugu answer mean the same thing.

*Click the top card to open the details.*

And she gets what she actually needs: how much money, which documents to bring, and where to apply.

### 0:55 – 1:25 · Complaint desk (Hindi and Marathi)
*Go to "Raise a complaint". Click the Hindi sample about no water in Hadapsar, then "Submit complaint".*

Now the other side: complaints. Someone in Pune writes in Hindi: "No water in our tap for five days."

*Result card appears. Point at "Water Supply", then "Urgent", then the orange repeat box.*

JanSetu sends it to Water Supply, marks it urgent, and here's my favourite bit. It spots that a neighbour already reported the same problem **in Marathi**. Different language, different words, same neighbourhood. So the officer sees one problem, not two.

### 1:25 – 1:40 · Officer dashboard
*Go to "Officer dashboard". Scroll slowly down to "Emerging themes".*

This is what the officer sees, live. Complaints come in from all over, in many languages, and similar ones are grouped into themes automatically: water, roads, ration cards. You can see what's going wrong where before it blows up.

### 1:40 – 1:55 · Under the hood and the numbers
*Go to "Evaluation". Let the bars be visible.*

The whole thing runs on just one AI model, **Param 2 Embedding**. No chatbot, no translation API, nothing hidden. And we tested it honestly on questions it had never seen. It finds the right scheme first 91% of the time and in the top three every time, while plain keyword search manages about 24%.

### 1:55 – 2:05 · Close
*Go back to the home page.*

Every citizen, every language, one bridge. That's JanSetu. Try it yourself at jansetu.duckdns.org. Thank you.

---

## Recording tips
- **Record:** press `Win + Alt + R` (Xbox Game Bar) to start and stop, or use OBS. Record in 1080p, with the browser full-screen (`F11`) and zoom at 100–110%.
- **Do a practice run first** on the live site, so every click above is cached and instant.
- **Hide everything personal:** close other tabs, bookmarks and notifications, and use Focus mode.
- **Audio matters more than video.** Use earphones with a mic, in a quiet room. Record the voice separately if that's easier, then lay it over the screen recording.
- **Don't chase perfection.** One small stumble sounds human. If a section goes badly, just redo that section and cut it in.
- Each time you submit the sample complaint, a new ticket is created. That's fine for a demo.
- Upload to YouTube as **Unlisted** (or Google Drive with "Anyone with the link"), then put the link in the README and the submission form.
