------------------------------ MODULE Rewards ------------------------------
(* The reward moment queue of frontend/src/farm/rewards.ts: moments wait in rank order behind the one on screen,   *)
(* a quest visit plays in the world instead of on screen, and each moment leaves the queue by playing.             *)
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Kinds,    \* the kinds of moment the model adds
          MaxAdds   \* how many moments arrive before the model stops adding

Rank == [toast |-> 0, visit |-> 1, season |-> 2, home |-> 3, grow |-> 4, milestone |-> 4,
         visitor |-> 5, level |-> 6, land |-> 6, round |-> 7, wrap |-> 8]

VARIABLES queue,   \* the moments waiting, the head first; a moment is its kind and the order it arrived in
          added,   \* how many moments have arrived
          act,     \* the step just taken
          played,  \* history: the moments that played, in order
          merged   \* history: toasts a newer toast replaced, and visits asked for while one was already queued

vars == <<queue, added, act, played, merged>>

Places(q, k) == {i \in 1..Len(q) : q[i].kind = k}
Least(places) == CHOOSE i \in places : \A j \in places : i <= j
Without(q, at) == SubSeq(q, 1, at - 1) \o SubSeq(q, at + 1, Len(q))

\* The head is on screen, unless it is a visit, which plays in the world.
Showing == queue # <<>> /\ Head(queue).kind # "visit"

Init == queue = <<>> /\ added = 0 /\ act = [type |-> "init"] /\ played = <<>> /\ merged = {}

\* A second visit joins the one queued, a new toast takes the place of the one queued, and anything else goes in
\* ahead of the first waiting moment that outranks it, never ahead of the one on screen.
Add(k) ==
    LET moment == [kind |-> k, id |-> added + 1]
        same == Places(queue, k)
        later == {i \in (IF Showing THEN 2 ELSE 1)..Len(queue) : Rank[queue[i].kind] > Rank[k]}
    IN /\ added < MaxAdds
       /\ added' = added + 1
       /\ IF k = "visit" /\ same # {} THEN queue' = queue /\ merged' = merged \cup {moment}
          ELSE IF k = "toast" /\ same # {}
               THEN /\ queue' = [queue EXCEPT ![Least(same)] = moment]
                    /\ merged' = merged \cup {queue[Least(same)]}
          ELSE /\ queue' = IF later = {} THEN Append(queue, moment)
                           ELSE SubSeq(queue, 1, Least(later) - 1) \o <<moment>> \o SubSeq(queue, Least(later), Len(queue))
               /\ UNCHANGED merged
       /\ UNCHANGED played
       /\ act' = [type |-> "add", kind |-> k]

\* The moment on screen has played.
Next ==
    /\ Showing
    /\ queue' = Tail(queue) /\ played' = Append(played, Head(queue))
    /\ UNCHANGED <<added, merged>>
    /\ act' = [type |-> "next"]

\* The hero finished his visit in the world.
Visited ==
    /\ Places(queue, "visit") # {}
    /\ LET at == Least(Places(queue, "visit"))
       IN queue' = Without(queue, at) /\ played' = Append(played, queue[at])
    /\ UNCHANGED <<added, merged>>
    /\ act' = [type |-> "visited"]

Step == (\E k \in Kinds : Add(k)) \/ Next \/ Visited

Spec == Init /\ [][Step]_vars

-----------------------------------------------------------------------------
Range(q) == {q[i] : i \in 1..Len(q)}
Ids(moments) == {moment.id : moment \in moments}

TypeOK ==
    /\ added \in 0..MaxAdds
    /\ \A moment \in Range(queue) \cup Range(played) \cup merged : moment.kind \in Kinds /\ moment.id \in 1..added

\* Every moment that arrived is in exactly one place: waiting, played, or merged into another.
\* So none plays twice and none is lost.
EachMomentOnce ==
    /\ Ids(Range(queue)) \cup Ids(Range(played)) \cup Ids(merged) = 1..added
    /\ Len(queue) + Len(played) + Cardinality(merged) = added

\* Only a repeated toast or visit is ever merged away. Every other moment plays.
OnlyRepeatsMerge == \A moment \in merged : moment.kind \in {"toast", "visit"}

OneToastOneVisit == Cardinality(Places(queue, "toast")) <= 1 /\ Cardinality(Places(queue, "visit")) <= 1

\* Behind the head, moments wait in rank order, and equals in the order they arrived.
WaitInOrder ==
    \A i, j \in 2..Len(queue) :
        i < j => \/ Rank[queue[i].kind] < Rank[queue[j].kind]
                 \/ Rank[queue[i].kind] = Rank[queue[j].kind] /\ queue[i].id < queue[j].id

\* Nothing that arrives takes the screen from the moment on it. A newer toast only refreshes a toast.
ShownStays == [][Showing /\ act'.type = "add" => Head(queue').kind = Head(queue).kind]_vars

\* What plays from the screen is always the head, so play order is queue order.
PlaysTheHead == [][act'.type = "next" => played' = Append(played, Head(queue))]_vars

\* The queue always drains: once moments stop arriving, if each one on screen is eventually dismissed and each
\* visit eventually finishes, the queue empties and stays empty.
Drains == WF_vars(Next) /\ WF_vars(Visited) => <>[](queue = <<>>)

\* And every moment that arrived has by then played or been merged, which with EachMomentOnce means exactly once.
AllPlayed == WF_vars(Next) /\ WF_vars(Visited) => <>[](Len(played) + Cardinality(merged) = added)
=============================================================================
