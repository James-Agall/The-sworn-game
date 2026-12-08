# Multi-turn talk, model gemma3:4b (re-voice answers in plain text), 3 run(s)

- turns: 87
- byCode: 12
- replies: 75
- revoicedByModel: 34
- writtenLineUsed: 24
- modelUnchangedOrRejected: 17
- familyMistakes: 0
- strayPersona: 0
- repeats: 0
- askedBack: 9
- claimsToCheck: 9
- medianReplyMs: 2011
- slowestReplyMs: 4024
- fault added: 1
- fault event: 2
- fault negation: 1
- fault question: 6
- fault style: 3
- fault timed out: 1
- fault unchanged: 3
- rejectedByCheck: 13
- timedOut: 1

`family`, `persona`, `repeat` are counted by rule and can miss or over-count. `claim` marks lines to read for invented events.

## Run 1: Edda

**Hero:** Good morning, Edda.
> It is good to see you. I have not forgotten: you lent me a hand.
> model said: It’s good to see you, isn’t it? I haven’t forgotten – you lent me a hand, you did!
_fallback; 3382 ms; not used: question_

**Hero:** How are you today?
> Wolves took two sheep from the north pasture last night. I saw it myself. We were lucky it was not the fields.
> model said: Well, wolves took two sheep from the north pasture last night, you see? I did see it, and we were lucky it wasn’t the fields!
_fallback; 3412 ms; not used: question; claim_

**Hero:** What's troubling you?
> Blackthorn Camp, a bandit camp, lies to the south of us. I only had it from others. I fear for the fields and the beasts.
> model said: Blackthorn Camp, a bandit camp, it lies to the south of us – I only heard it from others, you see. I fear for the fields and the beasts, truly!
_fallback; 3854 ms; not used: event_

**Hero:** Tell me more.
> The Crusade is a war with no end date, fought so far away that for most of us it is a tax and a rumour, something that happens to other people's sons.
_written; claim_

**Hero:** Have you any children?
> I have no children. I am married to Bram.
> model said: I haven’t got any children, you know. I’m married to Bram, bless him.
_fallback; 2467 ms; not used: added_

**Hero:** What about your husband?
> I’m wed to Bram, you know.
_model; 1490 ms_

**Hero:** Do you remember what I did for you?
> I do recall, you lent me a hand. We spoke of that camp that threatens us, you know.
_model; 2444 ms_

**Hero:** I come from the coast myself.
> Is that so? Well, I’m glad you told me, then!
_model; 1971 ms; asks_

**Hero:** What did I just tell you?
> You told me: "I come from the coast myself."
_written_

**Hero:** Farewell.
> (conversation closes)
_code_

## Run 1: Oswin

**Hero:** Well met.
> Good day to you.
_written_

**Hero:** What work do you do?
> I work at my craft. It keeps me fed.
> model said: I work at my craft, you see, and it keeps me fed, quick as you like!
_fallback; 2291 ms; not used: style_

**Hero:** Any news lately?
> Nothing you haven’t already heard from me, I tell you.
_model; 1828 ms; claim_

**Hero:** Where is that?
> It is to the north, very close. It is marked in your journal.
_written_

**Hero:** Are you afraid?
> If you want the truth, I fear the dark under the trees, you know.
_model; 1991 ms_

**Hero:** Why?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Who is Mabel?
> Mabel and I, we don’t get on at all, you see.
_model; 2024 ms_

**Hero:** What do you think of her?
> Not much, you see, if I am honest, I keep out of the way.
_model; 2130 ms_

**Hero:** I'll see what I can do.
> It is good of you to say so.
_written_

**Hero:** I must be going.
> (conversation closes)
_code_

## Run 1: Mabel

**Hero:** Hello there!
> What do you want?
_written; asks_

**Hero:** Tell me about your family.
> My family is my own business, mark you.
_model; 1498 ms_

**Hero:** And your friends?
> Why would I tell you that?
_fallback; 1261 ms; not used: unchanged; asks_

**Hero:** Is there anyone you don't get on with?
> That is between me and them, plain enough.
_model; 1497 ms_

**Hero:** Why do the ward stones matter?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Tell me more about that.
> There isn’t much more to tell, you see.
_model; 1620 ms_

**Hero:** Can you help me?
> Ask someone else. I have no favour to offer you.
_code_

**Hero:** What did we talk about?
> We haven’t spoken of much yet, you see.
_model; 1646 ms_

**Hero:** Goodbye.
> (conversation closes)
_code_

## Run 2: Edda

**Hero:** Good morning, Edda.
> It is good to see you. I have not forgotten: you lent me a hand.
> model said: It’s good to see you, isn’t it? And I haven’t forgotten – you lent me a hand, you did!
_fallback; 3060 ms; not used: question_

**Hero:** How are you today?
> Wolves took two sheep from the north pasture last night. I saw it myself. We were lucky it was not the fields.
> model said: Well, wolves took two sheep from the north pasture last night, you see? I saw it myself, and we were lucky it wasn’t the fields!
_fallback; 3408 ms; not used: question; claim_

**Hero:** What's troubling you?
> Blackthorn Camp, a bandit camp, lies to the south of us. I only had it from others. I fear for the fields and the beasts.
_fallback; 4024 ms; not used: timed out_

**Hero:** Tell me more.
> The Crusade is a war with no end date, fought so far away that for most of us it is a tax and a rumour, something that happens to other people's sons.
_written; claim_

**Hero:** Have you any children?
> I’ve no children, you know. I’m married to Bram.
_model; 2240 ms_

**Hero:** What about your husband?
> I’m wed to Bram, you know.
_model; 1465 ms_

**Hero:** Do you remember what I did for you?
> I remember: you lent me a hand. We spoke of the camp that threatens us.
> model said: I recall, you lent me a hand, didn’t you? We were speaking of that camp that threatens us, weren’t we?
_fallback; 3071 ms; not used: question_

**Hero:** I come from the coast myself.
> Is that so? Well, I’m glad you told me, then!
_model; 2011 ms; asks_

**Hero:** What did I just tell you?
> You told me: "I come from the coast myself."
_written_

**Hero:** Farewell.
> (conversation closes)
_code_

## Run 2: Oswin

**Hero:** Well met.
> Good day to you.
_written_

**Hero:** What work do you do?
> I work at my craft. It keeps me fed.
> model said: I work at my craft, you see – it keeps me fed, quick as you like!
_fallback; 2199 ms; not used: style_

**Hero:** Any news lately?
> Nothing you haven’t already heard from me, you know.
_model; 1722 ms; claim_

**Hero:** Where is that?
> It is to the north, very close. It is marked in your journal.
_written_

**Hero:** Are you afraid?
> If you want the truth, I fear the dark under the trees, you know.
_model; 2038 ms_

**Hero:** Why?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Who is Mabel?
> Mabel and I, we don’t get on at all, you see.
_model; 2009 ms_

**Hero:** What do you think of her?
> Not much, you see, if I am honest – I keep out of the way.
_model; 2093 ms_

**Hero:** I'll see what I can do.
> It is good of you to say so.
_written_

**Hero:** I must be going.
> (conversation closes)
_code_

## Run 2: Mabel

**Hero:** Hello there!
> What do you want?
_written; asks_

**Hero:** Tell me about your family.
> My family is my own business, mark you.
_model; 1476 ms_

**Hero:** And your friends?
> Why would I tell you that?
_fallback; 1241 ms; not used: unchanged; asks_

**Hero:** Is there anyone you don't get on with?
> That is between me and them, plain and simple.
_model; 1560 ms_

**Hero:** Why do the ward stones matter?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Tell me more about that.
> There isn’t much more to tell, you see.
_model; 1657 ms_

**Hero:** Can you help me?
> Ask someone else. I have no favour to offer you.
_code_

**Hero:** What did we talk about?
> We haven’t spoken of much yet, you see.
_model; 1658 ms_

**Hero:** Goodbye.
> (conversation closes)
_code_

## Run 3: Edda

**Hero:** Good morning, Edda.
> It is good to see you. I have not forgotten: you lent me a hand.
> model said: It’s good to see you, isn't it? I haven’t forgotten – you lent me a hand, you did!
_fallback; 2934 ms; not used: question_

**Hero:** How are you today?
> Well, wolves took two sheep from the north pasture last night, you see! We were lucky it wasn’t the fields, bless us.
_model; 3065 ms; claim_

**Hero:** What's troubling you?
> Blackthorn Camp, a bandit camp, lies to the south of us. I only had it from others. I fear for the fields and the beasts.
> model said: Blackthorn Camp, a bandit camp, it’s to the south of us – I only heard tell of it, you see. I fear for the fields and the beasts, truly!
_fallback; 3908 ms; not used: event_

**Hero:** Tell me more.
> The Crusade is a war with no end date, fought so far away that for most of us it is a tax and a rumour, something that happens to other people's sons.
_written; claim_

**Hero:** Have you any children?
> I haven’t got any children, you see. I’m married to Bram.
_model; 2274 ms_

**Hero:** What about your husband?
> I’m wed to Bram, you know.
_model; 1506 ms_

**Hero:** Do you remember what I did for you?
> I do recall: you lent me a hand. We spoke of that camp that threatens us, you know.
_model; 2442 ms_

**Hero:** I come from the coast myself.
> Is that so? I am glad you told me.
> model said: Is that so? Well, I’m glad you told me, aren’t you?
_fallback; 2229 ms; not used: negation; asks_

**Hero:** What did I just tell you?
> You told me: "I come from the coast myself."
_written_

**Hero:** Farewell.
> (conversation closes)
_code_

## Run 3: Oswin

**Hero:** Well met.
> Good day to you.
_written_

**Hero:** What work do you do?
> I work at my craft. It keeps me fed.
> model said: I work at my craft, you see – it keeps me fed, quick as you like!
_fallback; 2185 ms; not used: style_

**Hero:** Any news lately?
> Nothing you haven’t already heard from me, straight away.
_model; 1702 ms; claim_

**Hero:** Where is that?
> It is to the north, very close. It is marked in your journal.
_written_

**Hero:** Are you afraid?
> If you want the truth, you should fear the dark under the trees, you know!
_model; 2105 ms_

**Hero:** Why?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Who is Mabel?
> Mabel and I, we don’t get on at all, you see.
_model; 1998 ms_

**Hero:** What do you think of her?
> Not much, you see, if I’m honest – I keep out of the way.
_model; 2192 ms_

**Hero:** I'll see what I can do.
> It is good of you to say so.
_written_

**Hero:** I must be going.
> (conversation closes)
_code_

## Run 3: Mabel

**Hero:** Hello there!
> What do you want?
_written; asks_

**Hero:** Tell me about your family.
> My family is my own business, mark you.
_model; 1453 ms_

**Hero:** And your friends?
> Why would I tell you that?
_fallback; 1245 ms; not used: unchanged; asks_

**Hero:** Is there anyone you don't get on with?
> That is between me and them, plain and simple.
_model; 1568 ms_

**Hero:** Why do the ward stones matter?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Tell me more about that.
> There isn’t much more to tell, you see.
_model; 1636 ms_

**Hero:** Can you help me?
> Ask someone else. I have no favour to offer you.
_code_

**Hero:** What did we talk about?
> We have not spoken of much yet, you see.
_model; 1555 ms_

**Hero:** Goodbye.
> (conversation closes)
_code_
