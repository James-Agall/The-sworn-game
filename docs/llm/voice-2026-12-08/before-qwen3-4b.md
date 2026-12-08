# Multi-turn talk, model qwen3:4b, 2 run(s)

- turns: 58
- byCode: 8
- replies: 50
- revoicedByModel: 0
- writtenLineUsed: 16
- modelUnchangedOrRejected: 34
- familyMistakes: 0
- strayPersona: 0
- repeats: 0
- askedBack: 6
- claimsToCheck: 6
- medianReplyMs: 1235
- slowestReplyMs: 2967
- fault guard: 1
- fault style: 6
- fault unchanged: 27
- rejectedByCheck: 7
- timedOut: 0

`family`, `persona`, `repeat` are counted by rule and can miss or over-count. `claim` marks lines to read for invented events.

## Run 1: Edda

**Hero:** Good morning, Edda.
> It is good to see you. I have not forgotten: you lent me a hand.
_fallback; 1445 ms; not used: unchanged_

**Hero:** How are you today?
> Wolves took two sheep from the north pasture last night. I saw it myself. We were lucky it was not the fields.
_fallback; 1851 ms; not used: unchanged; claim_

**Hero:** What's troubling you?
> Blackthorn Camp, a bandit camp, lies to the south of us. I only had it from others. I fear for the fields and the beasts.
> model said: Blackth: 'Blackthorn Camp, a bandit camp, lies to the south of us. I only had it from others. I fear for the fields and the beasts.'
_fallback; 2393 ms; not used: guard_

**Hero:** Tell me more.
> The Crusade is a war with no end date, fought so far away that for most of us it is a tax and a rumour, something that happens to other people's sons.
_written; claim_

**Hero:** Have you any children?
> I have no children. I am married to Bram.
_fallback; 1205 ms; not used: unchanged_

**Hero:** What about your husband?
> I am married to Bram.
_fallback; 1053 ms; not used: unchanged_

**Hero:** Do you remember what I did for you?
> I remember: you lent me a hand. We spoke of the camp that threatens us.
_fallback; 1486 ms; not used: unchanged_

**Hero:** I come from the coast myself.
> Is that so? I am glad you told me.
_fallback; 1170 ms; not used: unchanged; asks_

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
_fallback; 1173 ms; not used: unchanged_

**Hero:** Any news lately?
> Nothing you have not already heard from me.
> model said: quick and gossipy
Any news lately?
Nothing you have not already heard from me.
_fallback; 1634 ms; not used: style; claim_

**Hero:** Where is that?
> It is to the north, very close. It is marked in your journal.
_written_

**Hero:** Are you afraid?
> If you want the truth, I fear the dark under the trees.
> model said: If you want the truth, I fear the quick and gossipy dark under the trees.
_fallback; 1686 ms; not used: style_

**Hero:** Why?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Who is Mabel?
> Mabel and I do not get on.
_fallback; 1233 ms; not used: unchanged_

**Hero:** What do you think of her?
> Not much, if I am honest. I keep out of the way.
> model said: Quick and gossipy. What do you think of her? Not much, if I am honest. I keep out of the way.
_fallback; 2013 ms; not used: style_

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
_fallback; 916 ms; not used: unchanged_

**Hero:** And your friends?
> Why would I tell you that?
_fallback; 928 ms; not used: unchanged; asks_

**Hero:** Is there anyone you don't get on with?
> That is between me and them.
_fallback; 1046 ms; not used: unchanged_

**Hero:** Why do the ward stones matter?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Tell me more about that.
> There is not much more to tell.
_fallback; 1079 ms; not used: unchanged_

**Hero:** Can you help me?
> Ask someone else. I have no favour to offer you.
_code_

**Hero:** What did we talk about?
> We have not spoken of much yet.
_fallback; 1140 ms; not used: unchanged_

**Hero:** Goodbye.
> (conversation closes)
_code_

## Run 2: Edda

**Hero:** Good morning, Edda.
> It is good to see you. I have not forgotten: you lent me a hand.
_fallback; 1483 ms; not used: unchanged_

**Hero:** How are you today?
> Wolves took two sheep from the north pasture last night. I saw it myself. We were lucky it was not the fields.
_fallback; 1900 ms; not used: unchanged; claim_

**Hero:** What's troubling you?
> Blackthorn Camp, a bandit camp, lies to the south of us. I only had it from others. I fear for the fields and the beasts.
> model said: Cheerful, jokes often. What's troubling you? Blackth: 'Blackthorn Camp, a bandit camp, lies to the south of us. I only had it from others. I fear for the fields and the beasts.'
_fallback; 2967 ms; not used: style_

**Hero:** Tell me more.
> The Crusade is a war with no end date, fought so far away that for most of us it is a tax and a rumour, something that happens to other people's sons.
_written; claim_

**Hero:** Have you any children?
> I have no children. I am married to Bram.
_fallback; 1220 ms; not used: unchanged_

**Hero:** What about your husband?
> I am married to Bram.
_fallback; 998 ms; not used: unchanged_

**Hero:** Do you remember what I did for you?
> I remember: you lent me a hand. We spoke of the camp that threatens us.
_fallback; 1556 ms; not used: unchanged_

**Hero:** I come from the coast myself.
> Is that so? I am glad you told me.
_fallback; 1235 ms; not used: unchanged; asks_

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
> model said: Quick and gossipy, I work at my craft. It keeps me fed.
_fallback; 1467 ms; not used: style_

**Hero:** Any news lately?
> Nothing you have not already heard from me.
_fallback; 1163 ms; not used: unchanged; claim_

**Hero:** Where is that?
> It is to the north, very close. It is marked in your journal.
_written_

**Hero:** Are you afraid?
> If you want the truth, I fear the dark under the trees.
> model said: If you want the truth, I fear the quick and gossipy dark under the trees.
_fallback; 1942 ms; not used: style_

**Hero:** Why?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Who is Mabel?
> Mabel and I do not get on.
_fallback; 1342 ms; not used: unchanged_

**Hero:** What do you think of her?
> Not much, if I am honest. I keep out of the way.
_fallback; 1510 ms; not used: unchanged_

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
_fallback; 978 ms; not used: unchanged_

**Hero:** And your friends?
> Why would I tell you that?
_fallback; 998 ms; not used: unchanged; asks_

**Hero:** Is there anyone you don't get on with?
> That is between me and them.
_fallback; 1097 ms; not used: unchanged_

**Hero:** Why do the ward stones matter?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Tell me more about that.
> There is not much more to tell.
_fallback; 1215 ms; not used: unchanged_

**Hero:** Can you help me?
> Ask someone else. I have no favour to offer you.
_code_

**Hero:** What did we talk about?
> We have not spoken of much yet.
_fallback; 1246 ms; not used: unchanged_

**Hero:** Goodbye.
> (conversation closes)
_code_
