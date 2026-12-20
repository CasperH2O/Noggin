# Noggin

Noggin is a new AI brain for Jibo. Open it and talk with Jibo: he listens, answers in his own voice, moves with what he says, and uses skills along the way: his native skills, server skills from Jibo's cloud, and custom skills you add.

Noggin needs BEam 3.2.0 or newer, an internet connection and your own OpenAI API key. When you install it, BEacon asks you to agree to five permissions; Permissions below says why Noggin needs each one.

![Noggin: a white brain with a blue and an orange glow](banner.png)

## Getting started

1. Install Noggin. Then, on a phone or computer on the same network as Jibo, open the address you use for BEacon with **8131** instead of 8123, for example http://192.168.1.20:8131.
2. On the **Brain** tab, paste your OpenAI API key and tap **Save**. **Test key** checks it with OpenAI first.
3. Tap **Noggin** in Jibo's menu and say hello.

The key, "Hey Jibo", opening when Jibo sees you, who Jibo sees and the two memory switches are also in **Settings** under Noggin in BEacon. Like the full page, they have no password.

No key yet? Open Noggin anyway: Jibo shows a QR code on his screen that takes your phone straight to the Brain tab. Once you save the key, he starts talking.

## Talking with Jibo

- Open Noggin from the menu, or say "Hey Jibo, Noggin" (also "use your noggin", "open Noggin", "talk to Noggin" and a few more, below), or switch on **Open on "Hey Jibo"** (Behaviour tab, off by default): then "Hey Jibo" opens Noggin whenever Jibo is idle, and everything you ask goes through Noggin. Say "Hey Jibo": his ring turns orange while Noggin starts, then blue when he listens. Then talk.
- Or switch on **Open when Jibo sees you** (Behaviour tab, off by default): when Jibo is idle and awake, walking up and looking at him opens Noggin and he greets you. **Who opens it** is your family only (the faces Jibo knows from the Jibo app) or anyone who stays close in front of him for a few seconds. While Noggin is ready to open like this, Jibo's own greeting for people who arrive, and the other things he starts by himself through his cloud, stay away. After a conversation he does not start another one while he keeps seeing you: only when he has not seen your face for at least half a minute, and 10 minutes after the last conversation (you can change that). Every opening is a paid OpenAI conversation, so it only happens when you switch it on.
- Jibo says hi as soon as Noggin opens. Put **{name}** in a greeting ("Hi {name}!") and he says the name of the family member whose face opened Noggin, or of the one family member he sees when you open it another way. Otherwise he picks a greeting without it or leaves the name out. His ring is **blue** while he listens and **orange** while he thinks and talks.
- Talk normally and wait for his answer. He does not hear you while he speaks.
- Say **goodbye** to end, swipe down, stay quiet for a minute, or hold his head for 3 seconds.
- Pet his head and he reacts the way he does when idle, and knows you petted him. He chimes at each touch; a short stroke never ends the conversation. While he talks, he finishes his sentence first.
- When Jibo recognises you by face, Noggin is told who he sees, so he can greet you by name. Switch **Tell Noggin who Jibo sees** off on the Behaviour tab to keep names on Jibo.
- When something is wrong, Jibo tells you in his own words: no internet, OpenAI not answering, no credit left on your OpenAI account, or a key or setting that needs a look (then he shows the QR code to his settings page). If the connection drops for a moment, he reconnects once and carries on.
- **Dutch:** set **Language** to Dutch on the Behaviour tab and install the **Dutch Voice** skill from the store. Jibo then answers in Dutch, in his own Dutch voice made on Jibo himself, and switches to English when you ask him to, or when you keep speaking English. Say "doei" or "tot ziens" to end. Without Dutch Voice (or while it is still starting after Jibo boots), he talks English and says why.
- **French:** set **Language** to French on the Behaviour tab and install the **French Voice** skill from the store. Jibo then answers in French, in a French voice made to sound like his own, and switches to English when you ask him to, or when you keep speaking English. Say "au revoir" or "à bientôt" to end. Without French Voice (or while it is still starting after Jibo boots), he talks English and says why. Dutch Voice and French Voice fit on Jibo together: French Voice uses about 50 MB of his memory, Dutch Voice about 60 to 100 MB.
- With an admin key saved, Jibo gives you a heads-up after his greeting, once a day, when only 10% of your OpenAI spend limit is left (change or switch it off on the Usage tab).

During a conversation Jibo can tell you the time and date on his clock, set and cancel timers and alarms, change his volume, dance, play music and the radio, take a photo, play a game (word of the day or Circuit Saver), open his apps, get to know someone from his family list (their name, voice and face, with Jibo's own introductions; someone new he adds to the list first, after spelling the name back and asking you), go to sleep, look away (turn around), and ask his cloud for the weather, the news, your calendar, your commute, a personal report, a surprise or a picture of something. When another skill or app takes over, Noggin comes back afterwards with "Anything else?" (within 5 minutes, or 20 for the introductions; you can change that). Music, the radio, going to sleep and looking away end the conversation.

Jibo remembers. After a conversation he keeps a short note of it for two weeks, and the facts worth keeping about your household (names, pets, likes, plans), so he can come back to them next time. Say "remember that…", "forget that…" or "what did we talk about last week?" to ask him directly. Several people talk to Jibo and he cannot tell who is who, so what he remembers is shared by the whole household; he leaves out health details, codes, money, addresses and anything you ask him to keep secret.

## Opening Noggin by voice

Say "Hey Jibo" and then one of these, and Noggin opens:

- "Noggin", "open Noggin", "launch Noggin", "switch to Noggin"
- "use Noggin", "use your noggin", "let's use your noggin"
- "talk to Noggin", "talk with Noggin", "let's talk to Noggin", "chat with Noggin"

Say just the words, nothing more: "Hey Jibo, talk to Noggin about space" is not one of them. It needs Jibo to hear you through his cloud. With **Open on "Hey Jibo"** on, "Hey Jibo" alone opens Noggin instead.

## The settings page

The page has seven tabs. Changes apply to the next conversation.

- **Brain:** your OpenAI key and the models Noggin uses. Each model is picked from a list: the models Noggin was tested with (one is recommended), then other models your key can use. Next to each, Jibo shows whether your key can use it and when OpenAI shuts it down, and warns at the top when a chosen model is about to go.
- **Persona:** who Jibo is: his soul, his identity, his safety rules and more facts about him. Everything can be changed, and **Reset to default** brings back Noggin's own text. By default Jibo keeps every answer right for a young child (the Safety text); adults who use him alone can turn that off with **Child-safety rules** on the Behaviour tab, or in BEacon's Settings for Noggin. If you had edited the Soul to remove or reword the rules, turn the switch off or edit the Safety box after updating, or Jibo gets Noggin's rules as well.
- **Behaviour:** opening on "Hey Jibo" or when Jibo sees you, the greetings and coming-back lines (several per language, one picked at random), telling Noggin who Jibo sees, when a conversation ends, expressions and dances. Advanced settings for the microphone are folded away.
- **Skills:** which of Jibo's skills and cloud features Noggin may use, and up to 8 extra apps it may open by name, each with a line on what it does so Noggin knows when to open it. Scan finds the skills you installed through BEacon and fills in that line from their description; add each with one click. When you ask Noggin something an extra app can answer, your question goes along, so an app that supports this does not ask it again.
- **Memory:** the facts Jibo keeps and his notes of recent conversations: add, change or delete them, export them and import them again (adding to what he knows, or replacing it), or make him forget everything. Switch memory, or learning from conversations, off here.
- **Usage:** how often Jibo talks (conversations, time talked, average and longest, per day, and the latest ones, counted from the conversation logs, so with the logs on), and what Jibo costs on your OpenAI account: this month and what is left of your OpenAI budget, a forecast, the cost per conversation, the last 7 days per day and per model (with what Noggin uses each model for), what caching saved, and when Jibo is used. It needs an OpenAI admin key with **Read only** permission from the same organization as Jibo's key; Jibo checks that the key cannot change anything and refuses any other. Jibo asks OpenAI only when you open the tab or press Refresh.
- **History:** recent conversations as text, to read or download, with the expressions and eye emoji Jibo showed. Never audio, never the key.

The settings page has no password, like BEacon: anyone on your home network can open it. They can read the conversation history and what Jibo remembers, change settings and make him forget, and see the Usage tab. Noggin's own page shows the API key only as a hint, and the admin key is never shown again once saved. BEacon's Settings for Noggin also shows the API key.

## Permissions

- **Run in the background:** Noggin's settings page on port 8131, learning from a finished conversation, the twice-daily budget check, and opening on "Hey Jibo" or on seeing someone when you switch those on.
- **Microphone:** switching Jibo's own "Hey Jibo" off while Noggin has the microphone, so it does not cut in. Only while Noggin is open.
- **Run programs:** Noggin records the microphone with a separate small program (arecord) while a conversation is open. If the microphone or its driver fails, only that program stops: inside Jibo's own process the same failure could freeze his face and body. This permission lets a skill start any program on Jibo, so it is only used for that one.
- **Reach Jibo's own services:** the settings page asks BEacon for the skills you installed, for the Skills tab's Scan; and when you say yes to adding someone new to Jibo's family list, Noggin asks BEacon to add them, as its People page does. Removing or renaming people stays on BEacon's People page.
- **Read Jibo's knowledge base:** his timers and alarms, the names in his family list (to greet you by name, and to find the person he gets to know), and once, when you update from an earlier Noggin, its old data folder.

Noggin does not ask for the camera (it only hears whom Jibo's own face recognition sees), does not reach other devices on your home network (its settings page only answers them), and does not touch other files on Jibo.

## Privacy

What you say goes to OpenAI to be answered, with your key. So does, at the start of every conversation, what Jibo remembers (the facts and his recent notes), so he can use it; turn memory off on the Memory tab and none of it goes. When Noggin comes back after one of Jibo's skills or his cloud, what Jibo said meanwhile goes to OpenAI too (for example your calendar, your commute or a personal report), so Noggin can carry on from it. A question Noggin passes to an extra app goes to that app, which may send it to its own service (Look It Up sends it to Brave); it is also written in Jibo's own system log, even with conversation logs off. When you ask Jibo to get to know someone, the name you said goes to OpenAI as part of what you say; when that person is not in his family list, the names in the list (or their nicknames) go to OpenAI too, so he can tell you who is, and when several match, their names do. **Tell Noggin who Jibo sees** does not change this. Someone new Jibo adds to his family list is saved in it by first name, just as BEacon's People page adds them (with JiboSync on, your other Jibos get them too). When Jibo recognises someone from his family list by face, their name goes to OpenAI as well; switch **Tell Noggin who Jibo sees** off on the Behaviour tab to keep names on Jibo. With **Open when Jibo sees you** on, Jibo starts listening after his greeting without being asked, so what is said near him goes to OpenAI until the conversation ends; with **Anyone**, that includes visitors. With **Tell Noggin who Jibo sees** on as well, OpenAI is also told who looked at him (a name, or that it is someone he doesn't recognise) and how he greeted them. Noggin keeps conversation logs on Jibo as text, readable by anyone on your home network through the settings page; turn them off on the History tab if that is not what you want. The logs themselves are sent nowhere.

With **Learn from conversations** on (the default), each finished conversation's text and the facts Jibo keeps go to OpenAI once more, so a small model can write the note and pick out facts. The notes and facts stay on Jibo. With conversation logs off, Jibo keeps only what was said until that note is written. Turn learning off on the Memory tab and Jibo only remembers what you ask him to; turn memory off and he remembers nothing.

When you open the Brain tab, and after you save a new key, Jibo asks OpenAI which models your key can use and when they shut down. Only the key goes with that request, and the answer is kept in memory for 6 hours.

With an admin key saved, Jibo reads your account's costs, usage and spend limits from OpenAI when you open the Usage tab, and twice a day for the budget heads-up, and keeps them in memory for 15 minutes. He never keeps or shows the account's users, and never sees other keys' secrets.

## Updating from an earlier Noggin

The first time the new Noggin starts, it copies your key, settings, memory, persona and the latest conversations from its old folder on Jibo (`/opt/jibo/Knowledge/beacon/custom-skills/noggin`). Noggin is not allowed to delete that old folder, so it still holds your previous API key, memory and logs after the update. Once the update works, you can delete the old folder yourself.

## Licence

MIT (see LICENSE). Parts follow or adapt BEam (BSD-3-Clause), and the QR code generator is MIT; see THIRD_PARTY.md. For developers: see DEVELOPMENT.md.
