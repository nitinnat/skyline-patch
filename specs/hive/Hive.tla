-------------------------------- MODULE Hive --------------------------------
(* The beehive's honey (PR #624, backend/app/hive/service.py there): reading *)
(* the hive adds the honey of each measured flying day before today since it *)
(* was last read, up to what the hive holds, and moves `since` on; taking    *)
(* out honey empties it in whole jars. A day's weather may be stored late.   *)
EXTENDS Integers, FiniteSets

CONSTANTS
    MaxDay,
    Holds,
    KeepGaps    \* TRUE: `since` stops at the first day not yet measured. FALSE: it moves past it, as the PR does.

VARIABLES
    today,
    measured,   \* the days whose weather is stored
    flying,     \* the stored days the bees flew
    since,      \* the first day the hive has not counted
    honey,      \* in days' honey
    jars,
    counted,    \* how often each day's honey was added: history
    act

vars == <<today, measured, flying, since, honey, jars, counted, act>>

Days == 1..MaxDay

Init ==
    /\ today = 1 /\ measured = {} /\ flying = {} /\ since = 1 /\ honey = 0 /\ jars = 0
    /\ counted = [d \in Days |-> 0]
    /\ act = [type |-> "init"]

NewDay ==
    /\ today < MaxDay
    /\ today' = today + 1
    /\ act' = [type |-> "day"]
    /\ UNCHANGED <<measured, flying, since, honey, jars, counted>>

(* A day's weather is stored, now or after a later forecast.                *)
Measure(d, flew) ==
    /\ d < today /\ d \notin measured
    /\ measured' = measured \cup {d}
    /\ flying' = IF flew THEN flying \cup {d} ELSE flying
    /\ act' = [type |-> "measure", day |-> d, flew |-> flew]
    /\ UNCHANGED <<today, since, honey, jars, counted>>

(* tended: the stored days from `since` to yesterday.                       *)
Read ==
    /\ LET past == {d \in measured : since <= d /\ d < today}
           gap == {d \in since..today - 1 : d \notin measured}
           upTo == IF KeepGaps /\ gap # {} THEN CHOOSE d \in gap : \A e \in gap : d <= e ELSE today
           added == {d \in past \cap flying : d < upTo}
           last == {d \in past : d < upTo}
       IN /\ last # {}
          /\ honey' = IF honey + Cardinality(added) > Holds THEN Holds ELSE honey + Cardinality(added)
          /\ counted' = [d \in Days |-> IF d \in added THEN counted[d] + 1 ELSE counted[d]]
          /\ since' = IF KeepGaps /\ gap # {} THEN upTo ELSE (CHOOSE d \in last : \A e \in last : e <= d) + 1
    /\ act' = [type |-> "read"]
    /\ UNCHANGED <<today, measured, flying, jars>>

Collect ==
    /\ honey > 0
    /\ jars' = jars + honey
    /\ honey' = 0
    /\ act' = [type |-> "collect"]
    /\ UNCHANGED <<today, measured, flying, since, counted>>

Next == NewDay \/ \E d \in Days, flew \in BOOLEAN : Measure(d, flew) \/ Read \/ Collect

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
TypeOK == honey \in 0..Holds /\ jars \in Nat /\ since \in 1..MaxDay

CountedOnce == \A d \in Days : counted[d] <= 1
Capped == honey <= Holds
(* Only a flying day's honey is ever added.                                 *)
OnlyFlyingDays == \A d \in Days : counted[d] > 0 => d \in flying
(* Every flying day before `since` has been counted: none is skipped.       *)
NoneSkipped == \A d \in flying : d < since => counted[d] = 1
JarsStay == [][jars <= jars']_vars

(* Once the weather is stored and the hive read, every flying day counts.   *)
Tended == WF_vars(Read) /\ \A d \in Days : WF_vars(\E flew \in BOOLEAN : Measure(d, flew))
EveryFlyingDayCounts == Tended => \A d \in Days : [](d \in flying ~> counted[d] = 1)
=============================================================================
