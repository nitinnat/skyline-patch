------------------------------ MODULE Sowings ------------------------------
(* Seeds sown in one greenhouse tray of backend/app/greenhouse, from sowing  *)
(* to leaving the tray: into a pot, or out into a bed's squares. Moving is a *)
(* request that reads the sowing first and moves it later, so two moves of   *)
(* one sowing can interleave.                                                *)
EXTENDS Naturals, FiniteSets

CONSTANTS
    Cells,        \* cells in the tray
    MaxSeeds,     \* seeds there are to sow, which bounds the model
    MaxSquares,   \* the most plants one plant-out's squares can take
    Txs,          \* concurrent move requests
    GuardedMove   \* TRUE: the move checks the plant is still in the tray. FALSE: kept to show the race.

VARIABLES
    home,      \* where each plant is: none (not sown yet), tray, pot or bed
    first,     \* the first tray cell of each sowing
    cells,     \* how many seedlings each sowing holds, one to a cell
    up,        \* whether each sowing has been seen to sprout
    bedCount,  \* how many plants each bed planting holds; 0 where there is none
    sown,      \* seeds sown so far
    tx,        \* each move request's own state
    act        \* the step just taken

vars == <<home, first, cells, up, bedCount, sown, tx, act>>

Ids == 1..MaxSeeds
None == "none"
Idle == [pc |-> "idle", op |-> None, id |-> 0, squares |-> 0, seen |-> 0]
Run(i) == first[i]..(first[i] + cells[i] - 1)
InTray == {i \in Ids : home[i] = "tray"}
Used == UNION {Run(i) : i \in InTray}
Unused == {i \in Ids : home[i] = None}
Fresh == CHOOSE i \in Unused : \A j \in Unused : i <= j
Min(a, b) == IF a < b THEN a ELSE b

Init ==
    /\ home = [i \in Ids |-> None]
    /\ first = [i \in Ids |-> 0]
    /\ cells = [i \in Ids |-> 0]
    /\ up = [i \in Ids |-> FALSE]
    /\ bedCount = [i \in Ids |-> 0]
    /\ sown = 0
    /\ tx = [t \in Txs |-> Idle]
    /\ act = [type |-> "init"]

(* sow: the tray is locked, and the seeds take the first run of empty cells.  *)
Sow(n) ==
    /\ sown + n <= MaxSeeds
    /\ \E at \in 0..(Cells - n) :
        /\ at..(at + n - 1) \cap Used = {}
        /\ \A before \in 0..(at - 1) : before..(before + n - 1) \cap Used # {}
        /\ home' = [home EXCEPT ![Fresh] = "tray"]
        /\ first' = [first EXCEPT ![Fresh] = at]
        /\ cells' = [cells EXCEPT ![Fresh] = n]
    /\ sown' = sown + n
    /\ act' = [type |-> "sow", cells |-> n]
    /\ UNCHANGED <<up, bedCount, tx>>

(* mark_sprouted: the gardener's word that the seeds are up.                  *)
Sprout(i) ==
    /\ home[i] = "tray" /\ ~up[i]
    /\ up' = [up EXCEPT ![i] = TRUE]
    /\ act' = [type |-> "sprout", id |-> i]
    /\ UNCHANGED <<home, first, cells, bedCount, sown, tx>>

(* pot_up and plant_out start alike: the sowing is read with no lock. It      *)
(* must be in the tray and up.                                                *)
StartMove(t, op, i, squares) ==
    /\ tx[t].pc = "idle"
    /\ tx' = [tx EXCEPT ![t] =
            IF home[i] = "tray" /\ up[i]
            THEN [pc |-> "read", op |-> op, id |-> i, squares |-> squares, seen |-> cells[i]]
            ELSE [pc |-> "refused", op |-> op, id |-> i, squares |-> squares, seen |-> 0]]
    /\ act' = [type |-> op, tx |-> t, id |-> i, squares |-> squares]
    /\ UNCHANGED <<home, first, cells, up, bedCount, sown>>

(* The move itself is one UPDATE of the plant's pot that only applies while   *)
(* the plant is still in the tray it was read in, and the rest of the         *)
(* request commits with it. A plant-out that takes fewer plants than were     *)
(* sown leaves the rest on the sowing's last cells, as a sowing of their own. *)
Move(t) ==
    LET i == tx[t].id
        planted == Min(tx[t].seen, tx[t].squares)
        left == tx[t].seen - planted
    IN  /\ tx[t].pc = "read"
        /\ IF GuardedMove /\ home[i] # "tray"
           THEN /\ tx' = [tx EXCEPT ![t].pc = "refused"]
                /\ UNCHANGED <<home, first, cells, up, bedCount>>
           ELSE /\ tx' = [tx EXCEPT ![t].pc = "done"]
                /\ IF tx[t].op = "pot_up"
                   THEN /\ home' = [home EXCEPT ![i] = "pot"]
                        /\ UNCHANGED <<first, cells, up, bedCount>>
                   ELSE /\ bedCount' = [bedCount EXCEPT ![i] = planted]
                        /\ IF left = 0
                           THEN /\ home' = [home EXCEPT ![i] = "bed"]
                                /\ cells' = [cells EXCEPT ![i] = planted]
                                /\ UNCHANGED <<first, up>>
                           ELSE /\ home' = [home EXCEPT ![i] = "bed", ![Fresh] = "tray"]
                                /\ cells' = [cells EXCEPT ![i] = planted, ![Fresh] = left]
                                /\ first' = [first EXCEPT ![Fresh] = first[i] + planted]
                                /\ up' = [up EXCEPT ![Fresh] = up[i]]
        /\ act' = [type |-> "move", tx |-> t]
        /\ UNCHANGED sown

Finish(t) ==
    /\ tx[t].pc \in {"done", "refused"}
    /\ tx' = [tx EXCEPT ![t] = Idle]
    /\ act' = [type |-> "finish", tx |-> t]
    /\ UNCHANGED <<home, first, cells, up, bedCount, sown>>

Next ==
    \/ \E n \in 1..Cells : Sow(n)
    \/ \E i \in Ids : Sprout(i)
    \/ \E t \in Txs :
        \/ \E i \in Ids : StartMove(t, "pot_up", i, 0)
        \/ \E i \in Ids, squares \in 1..MaxSquares : StartMove(t, "plant_out", i, squares)
        \/ Move(t)
        \/ Finish(t)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
RECURSIVE Sum(_, _)
Sum(f, S) == IF S = {} THEN 0 ELSE LET x == CHOOSE x \in S : TRUE IN f[x] + Sum(f, S \ {x})

TypeOK ==
    /\ home \in [Ids -> {None, "tray", "pot", "bed"}]
    /\ first \in [Ids -> 0..Cells]
    /\ cells \in [Ids -> 0..Cells]
    /\ up \in [Ids -> BOOLEAN]
    /\ bedCount \in [Ids -> 0..Cells]
    /\ sown \in 0..MaxSeeds
    /\ \A t \in Txs : tx[t].pc \in {"idle", "read", "done", "refused"}

NoCellDoubleBooked ==
    /\ \A i \in InTray : Run(i) \subseteq 0..(Cells - 1)
    /\ \A i, j \in InTray : i # j => Run(i) \cap Run(j) = {}
(* Every seed sown is one seedling somewhere: in the tray, a pot or a bed.    *)
SeedlingsConserved ==
    /\ Sum(cells, Ids) = sown
    /\ \A i \in Ids : home[i] = "bed" => bedCount[i] = cells[i]
NeverInPotAndBed == \A i \in Ids : bedCount[i] > 0 <=> home[i] = "bed"
OnlySproutedMove == \A i \in Ids : home[i] \in {"pot", "bed"} => up[i]

(* Sown, then sprouted, then potted up or planted out, and never back.        *)
Rank(place) == CASE place = None -> 0 [] place = "tray" -> 1 [] OTHER -> 2
OneWay ==
    [][\A i \in Ids :
        /\ Rank(home[i]) <= Rank(home'[i])
        /\ home[i] \in {"pot", "bed"} => home'[i] = home[i]
        /\ up[i] => up'[i]]_vars

(* A request that has started runs to its end. Nothing here waits on a lock.  *)
RequestsRun == \A t \in Txs : WF_vars(Move(t)) /\ WF_vars(Finish(t))
(* The gardener's part, which no code can promise: seeds that can be marked   *)
(* as up are, and seedlings that are up are moved on, sooner or later.        *)
GardenerActs ==
    \A i \in Ids :
        /\ WF_vars(Sprout(i))
        /\ SF_vars(\E t \in Txs : StartMove(t, "pot_up", i, 0) /\ home[i] = "tray" /\ up[i])

EveryMoveEnds == RequestsRun => \A t \in Txs : tx[t].pc # "idle" ~> tx[t].pc = "idle"
EverySowingLeavesTheTray ==
    RequestsRun /\ GardenerActs => \A i \in Ids : home[i] = "tray" ~> home[i] \in {"pot", "bed"}
=============================================================================
