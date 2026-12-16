------------------------------- MODULE Broods -------------------------------
(* A butterfly's brood on one host plant (PR #611, backend/app/farm/broods.py*)
(* there): laid on a plant in leaf, it grows on warm days and emerges once it *)
(* has had enough; a brood still growing ends when its plant goes dormant or *)
(* is taken out. The row is brought up to date only when the broods are     *)
(* listed, which may be days after what happened to the plant. Laying lists *)
(* too, and a brood that emerged is kept while a new one may be laid.        *)
EXTENDS Integers

CONSTANTS
    Need,        \* the warm days a brood needs to emerge
    MaxDay,
    DormancyDated  \* TRUE: listing knows when the plant went dormant, as it knows when it was removed. FALSE: the PR as written.

VARIABLES
    day,
    host,        \* the plant: "leaf", "dormant" or "gone"
    brood,       \* the newest brood: "none", "growing", "emerged" or "ended"
    warm,        \* warm days since the brood was laid
    warmAtLeft,  \* warm days the brood had when its plant first left leaf after laying, or -1
    starved,     \* the plant left leaf before the brood had its warm days: history
    raised,      \* the broods that emerged, kept
    act

vars == <<day, host, brood, warm, warmAtLeft, starved, raised, act>>

Init ==
    /\ day = 1 /\ host = "leaf" /\ brood = "none" /\ warm = 0 /\ warmAtLeft = -1 /\ starved = FALSE /\ raised = 0
    /\ act = [type |-> "init"]

NewDay(isWarm) ==
    /\ day < MaxDay
    /\ day' = day + 1
    /\ warm' = IF isWarm /\ brood = "growing" /\ warm < Need THEN warm + 1 ELSE warm
    /\ act' = [type |-> "day", warm |-> isWarm]
    /\ UNCHANGED <<host, brood, warmAtLeft, starved, raised>>

Leave(to) ==
    /\ host # "gone" /\ host # to
    /\ host' = to
    /\ warmAtLeft' = IF brood = "growing" /\ warmAtLeft = -1 THEN warm ELSE warmAtLeft
    /\ starved' = (starved \/ (brood = "growing" /\ warmAtLeft = -1 /\ warm < Need))
    /\ act' = [type |-> "host", to |-> to]
    /\ UNCHANGED <<day, brood, warm, raised>>

Wake ==
    /\ host = "dormant"
    /\ host' = "leaf"
    /\ act' = [type |-> "wake"]
    /\ UNCHANGED <<day, brood, warm, warmAtLeft, starved, raised>>

(* list_broods: the warm days counted up to the plant's removal, or up to its *)
(* dormancy where that is known; it emerges if they are enough, and ends if  *)
(* not while its plant is out of leaf.                                       *)
Listing ==
    /\ brood = "growing"
    /\ LET counted == IF warmAtLeft # -1 /\ (host = "gone" \/ DormancyDated) THEN warmAtLeft ELSE warm
           out == host # "leaf" \/ (DormancyDated /\ warmAtLeft # -1)
       IN brood' = IF counted >= Need THEN "emerged" ELSE IF out THEN "ended" ELSE "growing"
    /\ brood' # brood
    /\ raised' = IF brood' = "emerged" THEN raised + 1 ELSE raised
    /\ UNCHANGED <<day, host, warm, warmAtLeft, starved>>

List == Listing /\ act' = [type |-> "list"]

(* lay_brood, then the listing: a new brood on a plant in leaf with none    *)
(* growing; with one growing nothing is laid, and the listing may move it on.*)
Lay ==
    /\ host = "leaf"
    /\ act' = [type |-> "lay"]
    /\ \/ /\ brood # "growing"
          /\ brood' = "growing" /\ warm' = 0 /\ warmAtLeft' = -1 /\ starved' = FALSE
          /\ UNCHANGED <<day, host, raised>>
       \/ Listing

Next == Lay \/ NewDay(TRUE) \/ NewDay(FALSE) \/ Leave("dormant") \/ Leave("gone") \/ Wake \/ List

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
TypeOK ==
    /\ host \in {"leaf", "dormant", "gone"}
    /\ brood \in {"none", "growing", "emerged", "ended"}
    /\ warm \in 0..Need
    /\ raised \in 0..MaxDay

(* Only a brood whose plant stayed in leaf until it had its warm days is    *)
(* raised.                                                                  *)
RaisedOnlyWhenFed == brood = "emerged" => ~starved
(* An emerged brood is kept for the field guide, whatever its plant does.   *)
EmergedStays == [][raised' >= raised]_vars

Listed == WF_vars(List)
(* A brood on a plant taken out emerges or ends at the next listing.        *)
RemovedResolves == Listed => (brood = "growing" /\ host = "gone" ~> brood # "growing")
=============================================================================
