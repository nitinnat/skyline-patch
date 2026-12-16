------------------------------- MODULE Round -------------------------------
(* The morning round of frontend/src/farm/round.ts: he walks pot to pot through the quests open when it began,     *)
(* is asked each pot's quests at its side, and every way out ends on a tally.                                      *)
EXTENDS Naturals, FiniteSets

CONSTANTS PotOf,   \* the pot each quest is at, as a sequence indexed by quest
          Reward   \* the coins each quest pays

\* The garden the config checks: two quests at pot 1 and one at pot 2.
SmallPotOf == <<1, 1, 2>>
SmallReward == <<5, 10, 20>>

Quests == DOMAIN PotOf
Pots == {PotOf[q] : q \in Quests}
None == 0
NoTally == [looked |-> 0, of |-> 0, coins |-> 0]

VARIABLES phase,           \* "off", "walking", "asking" or "finished"
          quests,          \* the round's course: the quests open when it began
          done, skipped,   \* the ones settled so far
          pot,             \* the pot he is asking at
          toward, next,    \* while walking: the pots offered to the scene, and the one it picked
          tally,           \* what the finish shows
          act,             \* the step just taken
          seen, went, rest \* history: quests asked at their pot, quests the day took away, quests left at the finish

course == <<quests, done, skipped>>
vars == <<phase, quests, done, skipped, pot, toward, next, tally, act, seen, went, rest>>

Ahead == quests \ (done \cup skipped)
PotsOf(qs) == {PotOf[q] : q \in qs}
At(qs, p) == {q \in qs : PotOf[q] = p}
Active == phase \in {"walking", "asking"}

RECURSIVE Coins(_)
Coins(qs) == IF qs = {} THEN 0 ELSE LET q == CHOOSE one \in qs : TRUE IN Reward[q] + Coins(qs \ {q})

Walk(qs, d, s, to, nx) ==
    /\ phase' = "walking" /\ quests' = qs /\ done' = d /\ skipped' = s
    /\ pot' = None /\ toward' = to /\ next' = nx /\ tally' = NoTally /\ rest' = {}

Ask(qs, d, s, p) ==
    /\ phase' = "asking" /\ quests' = qs /\ done' = d /\ skipped' = s
    /\ pot' = p /\ toward' = {} /\ next' = None /\ tally' = NoTally /\ rest' = {}

Finish(qs, d, s) ==
    /\ phase' = "finished" /\ quests' = {} /\ done' = {} /\ skipped' = {}
    /\ pot' = None /\ toward' = {} /\ next' = None
    /\ tally' = [looked |-> Cardinality(PotsOf(d)), of |-> Cardinality(PotsOf(qs)), coins |-> Coins(d)]
    /\ rest' = qs \ (d \cup s)

\* On at this pot while it has quests left, else to the pots still ahead, else the finish.
Onward(qs, d, s, p) ==
    LET left == qs \ (d \cup s) IN
    IF At(left, p) # {} THEN Ask(qs, d, s, p)
    ELSE IF left # {} THEN Walk(qs, d, s, PotsOf(left), None)
    ELSE Finish(qs, d, s)

Saw == seen' = seen \cup (IF phase' = "asking" THEN At(quests' \ (done' \cup skipped'), pot') ELSE {})

Init ==
    /\ phase = "off" /\ quests = {} /\ done = {} /\ skipped = {}
    /\ pot = None /\ toward = {} /\ next = None /\ tally = NoTally
    /\ act = [type |-> "init"] /\ seen = {} /\ went = {} /\ rest = {}

\* Starting takes the quests open today; with none open there is no round.
Start(open) ==
    /\ phase = "off"
    /\ Onward(open, {}, {}, None)
    /\ seen' = {} /\ went' = {}
    /\ act' = [type |-> "start", quests |-> open]

\* The scene names the pot it picked. The reducer takes any pot's id.
Heading(p) ==
    /\ phase = "walking"
    /\ next' = p
    /\ UNCHANGED <<phase, course, pot, toward, tally, seen, went, rest>>
    /\ act' = [type |-> "heading", pot |-> p]

Arrived(p) ==
    /\ phase = "walking"
    /\ Onward(quests, done, skipped, p)
    /\ Saw /\ UNCHANGED went
    /\ act' = [type |-> "arrived", pot |-> p]

\* The day's quests came back from the server, some done and some gone. Those still ahead settle, and one done in the
\* round that comes back open, its answer undone, goes back ahead. A walk keeps the pots it was offered until he
\* arrives, so the scene is not re-routed mid-step; an undone quest's pot joins them.
Sync(finished, gone) ==
    /\ Active
    /\ finished \cap gone = {}
    /\ LET back == done \ (finished \cup gone)
           d == (done \ back) \cup (finished \cap Ahead)
           s == skipped \cup (gone \cap Ahead)
       IN /\ (finished \cup gone) \cap Ahead # {} \/ back # {}
          /\ IF phase = "asking" THEN Onward(quests, d, s, pot)
             ELSE IF quests \ (d \cup s) # {} THEN Walk(quests, d, s, toward \cup PotsOf(back), next)
             ELSE Finish(quests, d, s)
    /\ Saw /\ went' = went \cup (gone \cap Ahead)
    /\ act' = [type |-> "sync", done |-> finished, gone |-> gone]

Skip ==
    /\ phase = "asking"
    /\ Onward(quests, done, skipped \cup At(Ahead, pot), None)
    /\ UNCHANGED <<seen, went>>
    /\ act' = [type |-> "skip"]

Leave ==
    /\ Active
    /\ Finish(quests, done, skipped)
    /\ UNCHANGED <<seen, went>>
    /\ act' = [type |-> "leave"]

Closed ==
    /\ phase = "finished"
    /\ phase' = "off" /\ tally' = NoTally /\ rest' = {}
    /\ UNCHANGED <<course, pot, toward, next, seen, went>>
    /\ act' = [type |-> "closed"]

ArriveWhereHeaded == \E p \in toward : Arrived(p)

Next ==
    \/ \E open \in SUBSET Quests \ {{}} : Start(open)
    \/ \E p \in Pots : Heading(p) \/ Arrived(p)
    \/ \E finished, gone \in SUBSET Quests : Sync(finished, gone)
    \/ Skip \/ Leave \/ Closed

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
TypeOK ==
    /\ phase \in {"off", "walking", "asking", "finished"}
    /\ quests \subseteq Quests /\ done \subseteq quests /\ skipped \subseteq quests
    /\ pot \in Pots \cup {None} /\ toward \subseteq Pots /\ next \in Pots \cup {None}

Settled == done \cap skipped = {}

\* He is never asked at a pot that needs nothing, and never walks with nothing left to walk to.
AsksOnlyWhereNeeded == phase = "asking" => At(Ahead, pot) # {}
WalksOnlyWithWorkAhead == phase = "walking" => Ahead # {} /\ PotsOf(Ahead) \subseteq toward

\* A quest counts as skipped only once he was asked it at its pot, or the day took it away.
NoQuestSkippedUnseen == skipped \subseteq seen \cup went

\* Only End round leaves quests behind: every other way to the tally has settled all of them.
OnlyLeavingLeavesQuests == phase = "finished" /\ rest # {} => act.type = "leave"

TallyWithinRound == tally.looked <= tally.of /\ tally.of <= Cardinality(Pots)

\* Every way out of a round goes through the tally, and the tally only closes.
ExitsThroughTally ==
    [][/\ Active => phase' \in {"walking", "asking", "finished"}
       /\ phase = "finished" => phase' = "off"]_vars

Tally == phase = "finished"

\* End round always ends it: if he is never forever kept from leaving, an active round reaches the tally.
EndRoundTerminates == WF_vars(Leave) => (Active ~> Tally)

\* Without End round too: if he keeps arriving where he is headed, at worst skips what he is asked, and in the end
\* stops undoing answers, it finishes.
Undoing == Active /\ Active' /\ ~(done \subseteq done')
WalkingRoundTerminates == WF_vars(ArriveWhereHeaded) /\ WF_vars(Skip) /\ <>[][~Undoing]_vars => (Active ~> Tally)

\* The tally never sticks: once shown and closed the round can start again.
TallyCloses == WF_vars(Closed) => (Tally ~> phase = "off")
=============================================================================
