# Multi-turn talk, model gemma3:4b, 1 run(s)

- turns: 29
- byCode: 4
- replies: 25
- revoicedByModel: 2
- writtenLineUsed: 8
- modelUnchangedOrRejected: 15
- familyMistakes: 0
- strayPersona: 0
- repeats: 0
- askedBack: 3
- claimsToCheck: 3
- medianReplyMs: 1779
- slowestReplyMs: 3461
- fault style: 1
- fault unchanged: 14
- rejectedByCheck: 1
- timedOut: 0

`family`, `persona`, `repeat` are counted by rule and can miss or over-count. `claim` marks lines to read for invented events.

## Run 1: Edda

**Hero:** Good morning, Edda.
> It is good to see you. I have not forgotten: you lent me a hand.
_fallback; 2411 ms; not used: unchanged_

**Hero:** How are you today?
> Wolves took two sheep from the north pasture last night. I saw it myself. We were lucky it was not the fields.
_fallback; 3461 ms; not used: unchanged; claim_

**Hero:** What's troubling you?
> Blackthorn Camp, a bandit camp, lies to the south of us. I only had it from others. I fear for the fields and the beasts.
_fallback; 3220 ms; not used: unchanged_

**Hero:** Tell me more.
> The Crusade is a war with no end date, fought so far away that for most of us it is a tax and a rumour, something that happens to other people's sons.
_written; claim_

**Hero:** Have you any children?
> I have no children. I am married to Bram.
_fallback; 1706 ms; not used: unchanged_

**Hero:** What about your husband?
> I am married to Bram.
_fallback; 1306 ms; not used: unchanged_

**Hero:** Do you remember what I did for you?
> I remember: you lent me a hand. We spoke of the camp that threatens us.
_fallback; 2363 ms; not used: unchanged_

**Hero:** I come from the coast myself.
> Is that so? I am glad you told me.
_fallback; 1882 ms; not used: unchanged; asks_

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
_fallback; 1821 ms; not used: unchanged_

**Hero:** Any news lately?
> Nothing you have not already heard from me.
_fallback; 1508 ms; not used: unchanged; claim_

**Hero:** Where is that?
> It is to the north, very close. It is marked in your journal.
_written_

**Hero:** Are you afraid?
> If you want the truth, I fear the dark under the trees.
_fallback; 1779 ms; not used: unchanged_

**Hero:** Why?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Who is Mabel?
> say: Mabel and I do not get on.
_model; 1567 ms_

**Hero:** What do you think of her?
> Not much, if I am honest. I keep out of the way.
_fallback; 1890 ms; not used: unchanged_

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
_fallback; 1358 ms; not used: unchanged_

**Hero:** And your friends?
> Why would I tell you that?
_fallback; 1360 ms; not used: unchanged; asks_

**Hero:** Is there anyone you don't get on with?
> That is between me and them.
_fallback; 1376 ms; not used: unchanged_

**Hero:** Why do the ward stones matter?
> Every settlement of any size has a warded boundary stone. It is the plain reason demons almost never come this far from the Hallowlands. But the wards do not renew themselves.
_written_

**Hero:** Tell me more about that.
> Say, there is not much more to tell.
_model; 1583 ms_

**Hero:** Can you help me?
> Ask someone else. I have no favour to offer you.
_code_

**Hero:** What did we talk about?
> We have not spoken of much yet.
> model said: say, a little boastful, proud, heroSaid: What did we talk about? say, We have not spoken of much yet.
_fallback; 2829 ms; not used: style_

**Hero:** Goodbye.
> (conversation closes)
_code_
