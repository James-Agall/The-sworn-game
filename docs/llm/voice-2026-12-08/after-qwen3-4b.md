# Multi-turn talk, model qwen3:4b (re-voice answers in JSON), 3 run(s)

- turns: 87
- byCode: 12
- replies: 75
- revoicedByModel: 30
- writtenLineUsed: 24
- modelUnchangedOrRejected: 21
- familyMistakes: 0
- strayPersona: 0
- repeats: 0
- askedBack: 6
- claimsToCheck: 9
- medianReplyMs: 1578
- slowestReplyMs: 2470
- fault family: 2
- fault guard: 2
- fault negation: 7
- fault question: 5
- fault unchanged: 5
- rejectedByCheck: 16
- timedOut: 0

`family`, `persona`, `repeat` are counted by rule and can miss or over-count. `claim` marks lines to read for invented events.

## Run 1: Edda

**Hero:** Good morning, Edda.
> It is good to see you. I have not forgotten: you lent me a hand.
> model said: Good to see you! Lend me a hand, and I'll never forget it.
_fallback; 1783 ms; not used: guard_

**Hero:** How are you today?
> Wolves took two sheep from the north pasture last night. I saw it myself. We were lucky it was not the fields.
_fallback; 2287 ms; not used: unchanged; claim_

**Hero:** What's troubling you?
> Blackthorn Camp, a bandit camp, lies south of us. I only got it from others. Fears for the fields and beasts.
_model; 2464 ms_

**Hero:** Tell me more.
> The Crusade is a war with no end date, fought so far away that for most of us it is a tax and a rumour, something that happens to other people's sons.
_written; claim_

**Hero:** Have you any children?
> I have no children. I am married to Bram.
> model said: No children, just Bram for a husband!
_fallback; 1348 ms; not used: family_

**Hero:** What about your husband?
> I am married to Bram.
> model said: Bram's my husband, you know.
_fallback; 1300 ms; not used: family_

**Hero:** Do you remember what I did for you?
> Ah! I remember: you lent me a hand. We spoke of the camp that threatens us.
_model; 2205 ms_

**Hero:** I come from the coast myself.
> Ah, glad you told me!
_model; 1303 ms_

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
> I work at my craft—keeps me fed, you see.
_model; 1851 ms_

**Hero:** Any news lately?
> Nothing you have not already heard from me.
> model said: You've heard it all from me already.
_fallback; 1368 ms; not used: negation; claim_

**Hero:** Where is that?
> It is to the north, very close. It is marked in your journal.
_written_

**Hero:** Are you afraid?
> Truth is, I fear the dark under the trees!
_model; 1603 ms_

**Hero:** Why?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Who is Mabel?
> Mabel and I do not get on.
> model said: Mabel and I don't get along, you know?
_fallback; 1578 ms; not used: question_

**Hero:** What do you think of her?
> Not much, honest. I keep out of the way.
_model; 1656 ms_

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
> My family is my own business.
> model said: My family's my own business. No question.
_fallback; 1528 ms; not used: negation_

**Hero:** And your friends?
> Why would I tell you that?
> model said: I'd tell you that, no doubt.
_fallback; 1350 ms; not used: negation; asks_

**Hero:** Is there anyone you don't get on with?
> That's between me and them.
_model; 1235 ms_

**Hero:** Why do the ward stones matter?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Tell me more about that.
> There's not much more to tell.
_model; 1321 ms_

**Hero:** Can you help me?
> Ask someone else. I have no favour to offer you.
_code_

**Hero:** What did we talk about?
> We've not spoken much yet.
_model; 1217 ms_

**Hero:** Goodbye.
> (conversation closes)
_code_

## Run 2: Edda

**Hero:** Good morning, Edda.
> It is good to see you. I have not forgotten: you lent me a hand.
> model said: Good to see you! I haven't forgotten—lent you a hand, remember?
_fallback; 1904 ms; not used: question_

**Hero:** How are you today?
> Wolves took two sheep from the north pasture last night. I saw it myself. We were lucky it was not the fields.
_fallback; 2279 ms; not used: unchanged; claim_

**Hero:** What's troubling you?
> Blackthorn Camp, a bandit camp, lies south of us. I only got it from others. Fear for the fields and beasts.
_model; 2389 ms_

**Hero:** Tell me more.
> The Crusade is a war with no end date, fought so far away that for most of us it is a tax and a rumour, something that happens to other people's sons.
_written; claim_

**Hero:** Have you any children?
> I've got no kids, but I'm married to Bram!
_model; 1694 ms_

**Hero:** What about your husband?
> I'm wed to Bram!
_model; 1148 ms_

**Hero:** Do you remember what I did for you?
> I remember: you lent me a hand. We spoke of the camp that threatens us.
> model said: Ah! Remember when you lent me a hand? We spoke of the camp that threatens us.
_fallback; 2174 ms; not used: question_

**Hero:** I come from the coast myself.
> Ah, glad you told me! That's sweet.
_model; 1659 ms_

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
> I work at my craft—keeps me fed!
_model; 1623 ms_

**Hero:** Any news lately?
> Nothing you have not already heard from me.
> model said: All that I've said, you've heard before.
_fallback; 1501 ms; not used: negation; claim_

**Hero:** Where is that?
> It is to the north, very close. It is marked in your journal.
_written_

**Hero:** Are you afraid?
> If you want the truth, I fear the dark under the trees.
_fallback; 1925 ms; not used: unchanged_

**Hero:** Why?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Who is Mabel?
> Mabel and I don't get along, you see.
_model; 1655 ms_

**Hero:** What do you think of her?
> Honest, not much. I keep out of the way.
_model; 1769 ms_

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
> My family is my own business.
> model said: My family's my own business, no doubt.
_fallback; 1641 ms; not used: negation_

**Hero:** And your friends?
> Why would I tell you that?
> model said: I'd tell you that? No.
_fallback; 1386 ms; not used: negation; asks_

**Hero:** Is there anyone you don't get on with?
> That's between me and them.
_model; 1265 ms_

**Hero:** Why do the ward stones matter?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Tell me more about that.
> There's not much more to tell.
_model; 1310 ms_

**Hero:** Can you help me?
> Ask someone else. I have no favour to offer you.
_code_

**Hero:** What did we talk about?
> We've not spoken much yet.
_model; 1272 ms_

**Hero:** Goodbye.
> (conversation closes)
_code_

## Run 3: Edda

**Hero:** Good morning, Edda.
> It is good to see you. I have not forgotten: you lent me a hand.
> model said: Good to see you! Remember? You lent me a hand.
_fallback; 1559 ms; not used: question_

**Hero:** How are you today?
> Wolves took two sheep from the north pasture last night. I saw it myself. We were lucky it was not the fields.
_fallback; 2354 ms; not used: unchanged; claim_

**Hero:** What's troubling you?
> Blackthorn Camp, that bandit place, lies south of us. I only got it from others, but I fear the fields and beasts.
_model; 2470 ms_

**Hero:** Tell me more.
> The Crusade is a war with no end date, fought so far away that for most of us it is a tax and a rumour, something that happens to other people's sons.
_written; claim_

**Hero:** Have you any children?
> I have no children. I am married to Bram.
> model said: Haha! No kids, just married to Bram!
_fallback; 1479 ms; not used: guard_

**Hero:** What about your husband?
> I'm wed to Bram!
_model; 1114 ms_

**Hero:** Do you remember what I did for you?
> I remember: you lent me a hand. We spoke of the camp that threatens us.
> model said: Ah! Remember when you lent me a hand? We spoke of the camp that threatens us.
_fallback; 2153 ms; not used: question_

**Hero:** I come from the coast myself.
> Oh, glad you told me!
_model; 1324 ms_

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
> I work at my craft—keeps me fed.
_model; 1598 ms_

**Hero:** Any news lately?
> Nothing you've not heard from me yet.
_model; 1414 ms; claim_

**Hero:** Where is that?
> It is to the north, very close. It is marked in your journal.
_written_

**Hero:** Are you afraid?
> Truth is, I fear the dark under the trees.
_model; 1659 ms_

**Hero:** Why?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Who is Mabel?
> Mabel and I don't get along, you see.
_model; 1628 ms_

**Hero:** What do you think of her?
> Not much, honest. I keep out of the way.
_model; 1708 ms_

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
> My family is my own business.
> model said: My family's my own business, no doubt.
_fallback; 1566 ms; not used: negation_

**Hero:** And your friends?
> Why would I tell you that?
_fallback; 1264 ms; not used: unchanged; asks_

**Hero:** Is there anyone you don't get on with?
> That's between me and them.
_model; 1266 ms_

**Hero:** Why do the ward stones matter?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Tell me more about that.
> There's not much more to say.
_model; 1342 ms_

**Hero:** Can you help me?
> Ask someone else. I have no favour to offer you.
_code_

**Hero:** What did we talk about?
> We've not spoken much yet.
_model; 1261 ms_

**Hero:** Goodbye.
> (conversation closes)
_code_
