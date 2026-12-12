-------------------------------- MODULE Beds --------------------------------
(* One raised bed of backend/app/beds: its size, the squares its plantings   *)
(* cover, whether it stands on the farm, its one pot, and the requests that  *)
(* change them. Each request is a database transaction that reads, takes row *)
(* locks and commits, so two of them can interleave.                         *)
EXTENDS Naturals, FiniteSets

CONSTANTS
    MaxW, MaxH,      \* the size the bed was bought at, its largest
    Txs,             \* concurrent requests
    ReadUnderLock,   \* TRUE: the code as it is. FALSE: the code before the fix, kept to show the race.
    Guarded          \* TRUE: the code as it is. FALSE: a bed's pot could be removed or cut, and a stored bed planted.

VARIABLES
    size,       \* the bed's committed size, as a rectangle at the corner
    plantings,  \* the committed plantings, each the rectangle of squares it covers
    placed,     \* whether the bed stands on the farm, or is put away in the shed
    pot,        \* the bed's one pot: whole, cut to another footprint, or removed
    potLock,    \* which request holds the row lock on the bed's pot
    areaLock,   \* which request holds the row lock on the bed's area
    tx,         \* each request's own state
    act         \* the step just taken

vars == <<size, plantings, placed, pot, potLock, areaLock, tx, act>>

None == "none"
Zero == [x |-> 0, y |-> 0, w |-> 0, h |-> 0]
Rects == {r \in [x : 0..MaxW - 1, y : 0..MaxH - 1, w : 1..MaxW, h : 1..MaxH] :
            r.x + r.w <= MaxW /\ r.y + r.h <= MaxH}
Sizes == {r \in Rects : r.x = 0 /\ r.y = 0}
Inside(r, bed) == r.x + r.w <= bed.w /\ r.y + r.h <= bed.h
Overlap(a, b) == a.x < b.x + b.w /\ b.x < a.x + a.w /\ a.y < b.y + b.h /\ b.y < a.y + a.h

Idle == [pc |-> "idle", op |-> None, arg |-> Zero, seen |-> Zero]
Step(t, pc) == tx' = [tx EXCEPT ![t].pc = pc] /\ act' = [type |-> pc, tx |-> t]

Init ==
    /\ size = [x |-> 0, y |-> 0, w |-> MaxW, h |-> MaxH]
    /\ plantings = {}
    /\ placed = TRUE
    /\ pot = "whole"
    /\ potLock = None
    /\ areaLock = None
    /\ tx = [t \in Txs |-> Idle]
    /\ act = [type |-> "init"]

(* plant_squares: the bed is read, its pot is locked, and the squares are     *)
(* checked against the bed's size and its live plantings. A bed in the shed   *)
(* takes none, and a removed pot cannot be locked.                            *)
StartPlant(t, r) ==
    /\ tx[t].pc = "idle"
    /\ tx' = [tx EXCEPT ![t] = [pc |-> "read", op |-> "plant", arg |-> r, seen |-> size]]
    /\ act' = [type |-> "plant", tx |-> t, at |-> r]
    /\ UNCHANGED <<size, plantings, placed, pot, potLock, areaLock>>

PlantCheck(t) ==
    /\ tx[t].pc = "read" /\ tx[t].op = "plant"
    /\ potLock = None
    /\ LET bed == IF ReadUnderLock THEN size ELSE tx[t].seen
           free == Inside(tx[t].arg, bed) /\ \A p \in plantings : ~Overlap(p, tx[t].arg)
           open == pot # "removed" /\ (Guarded => placed)
       IN  IF open /\ free THEN potLock' = t /\ Step(t, "write")
                           ELSE potLock' = potLock /\ Step(t, "refused")
    /\ UNCHANGED <<size, plantings, placed, pot, areaLock>>

PlantCommit(t) ==
    /\ tx[t].pc = "write" /\ tx[t].op = "plant"
    /\ plantings' = plantings \cup {tx[t].arg}
    /\ potLock' = None
    /\ Step(t, "done")
    /\ UNCHANGED <<size, placed, pot, areaLock>>

(* update_area with fit_bed: the area is locked, every planting must lie      *)
(* inside the new size, and the pot's size is written with the area's.        *)
StartResize(t, s) ==
    /\ tx[t].pc = "idle"
    /\ areaLock = None
    /\ areaLock' = t
    /\ tx' = [tx EXCEPT ![t] = [pc |-> "read", op |-> "resize", arg |-> s, seen |-> Zero]]
    /\ act' = [type |-> "resize", tx |-> t, to |-> s]
    /\ UNCHANGED <<size, plantings, placed, pot, potLock>>

ResizeCheck(t) ==
    /\ tx[t].pc = "read" /\ tx[t].op = "resize"
    /\ ReadUnderLock => potLock = None
    /\ IF \A p \in plantings : Inside(p, tx[t].arg)
       THEN /\ potLock' = IF ReadUnderLock THEN t ELSE potLock
            /\ areaLock' = areaLock
            /\ Step(t, "checked")
       ELSE /\ potLock' = potLock
            /\ areaLock' = None
            /\ Step(t, "refused")
    /\ UNCHANGED <<size, plantings, placed, pot>>

ResizeWrite(t) ==
    /\ tx[t].pc = "checked"
    /\ potLock \in {None, t}
    /\ potLock' = t
    /\ Step(t, "write")
    /\ UNCHANGED <<size, plantings, placed, pot, areaLock>>

ResizeCommit(t) ==
    /\ tx[t].pc = "write" /\ tx[t].op = "resize"
    /\ size' = tx[t].arg
    /\ potLock' = None
    /\ areaLock' = None
    /\ Step(t, "done")
    /\ UNCHANGED <<plantings, placed, pot>>

(* store_decoration: the bed's pot is locked, as a planting locks it, and the *)
(* bed goes to the shed only with no live planting.                           *)
StartStore(t) ==
    /\ tx[t].pc = "idle"
    /\ tx' = [tx EXCEPT ![t] = [pc |-> "read", op |-> "store", arg |-> Zero, seen |-> Zero]]
    /\ act' = [type |-> "store", tx |-> t]
    /\ UNCHANGED <<size, plantings, placed, pot, potLock, areaLock>>

StoreCheck(t) ==
    /\ tx[t].pc = "read" /\ tx[t].op = "store"
    /\ Guarded => potLock = None
    /\ IF plantings = {} THEN potLock' = (IF Guarded THEN t ELSE potLock) /\ Step(t, "write")
                         ELSE potLock' = potLock /\ Step(t, "refused")
    /\ UNCHANGED <<size, plantings, placed, pot, areaLock>>

StoreCommit(t) ==
    /\ tx[t].pc = "write" /\ tx[t].op = "store"
    /\ placed' = FALSE
    /\ potLock' = IF potLock = t THEN None ELSE potLock
    /\ Step(t, "done")
    /\ UNCHANGED <<size, plantings, pot, areaLock>>

(* place_decoration: a bed in the shed is put back on the farm.               *)
Place ==
    /\ ~placed
    /\ placed' = TRUE
    /\ act' = [type |-> "place"]
    /\ UNCHANGED <<size, plantings, pot, potLock, areaLock, tx>>

(* delete_pot on the bed's pot, and update_pot where it would move or reshape *)
(* the pot: both are refused.                                                 *)
StartUnpot(t, op) ==
    /\ tx[t].pc = "idle"
    /\ tx' = [tx EXCEPT ![t] = [pc |-> "read", op |-> op, arg |-> Zero, seen |-> Zero]]
    /\ act' = [type |-> op, tx |-> t]
    /\ UNCHANGED <<size, plantings, placed, pot, potLock, areaLock>>

UnpotCheck(t) ==
    /\ tx[t].pc = "read" /\ tx[t].op \in {"removePot", "patchPot"}
    /\ IF Guarded THEN pot' = pot /\ Step(t, "refused")
                  ELSE pot' = (IF tx[t].op = "removePot" THEN "removed" ELSE "cut") /\ Step(t, "done")
    /\ UNCHANGED <<size, plantings, placed, potLock, areaLock>>

(* pick of the lot: the plant is read live, the bed's pot is locked, and the   *)
(* harvest is logged and the planting ended only if it is still live under    *)
(* the lock.                                                                  *)
StartHarvest(t, r) ==
    /\ tx[t].pc = "idle"
    /\ r \in plantings
    /\ tx' = [tx EXCEPT ![t] = [pc |-> "read", op |-> "harvest", arg |-> r, seen |-> Zero]]
    /\ act' = [type |-> "harvest", tx |-> t, at |-> r]
    /\ UNCHANGED <<size, plantings, placed, pot, potLock, areaLock>>

HarvestCheck(t) ==
    /\ tx[t].pc = "read" /\ tx[t].op = "harvest"
    /\ potLock = None
    /\ IF tx[t].arg \in plantings THEN potLock' = t /\ Step(t, "write")
                                  ELSE potLock' = potLock /\ Step(t, "refused")
    /\ UNCHANGED <<size, plantings, placed, pot, areaLock>>

HarvestCommit(t) ==
    /\ tx[t].pc = "write" /\ tx[t].op = "harvest"
    /\ plantings' = plantings \ {tx[t].arg}
    /\ potLock' = None
    /\ Step(t, "done")
    /\ UNCHANGED <<size, placed, pot, areaLock>>

Finish(t) ==
    /\ tx[t].pc \in {"done", "refused"}
    /\ tx' = [tx EXCEPT ![t] = Idle]
    /\ act' = [type |-> "finish", tx |-> t]
    /\ UNCHANGED <<size, plantings, placed, pot, potLock, areaLock>>

(* Removing a planting's plant, which queues on the pot like a planting.      *)
Clear(r) ==
    /\ r \in plantings
    /\ potLock = None
    /\ plantings' = plantings \ {r}
    /\ act' = [type |-> "clear", at |-> r]
    /\ UNCHANGED <<size, placed, pot, potLock, areaLock, tx>>

Next ==
    \/ \E t \in Txs :
        \/ \E r \in Rects : StartPlant(t, r)
        \/ \E s \in Sizes : StartResize(t, s)
        \/ PlantCheck(t) \/ PlantCommit(t)
        \/ ResizeCheck(t) \/ ResizeWrite(t) \/ ResizeCommit(t)
        \/ StartStore(t) \/ StoreCheck(t) \/ StoreCommit(t)
        \/ \E op \in {"removePot", "patchPot"} : StartUnpot(t, op)
        \/ UnpotCheck(t)
        \/ \E r \in Rects : StartHarvest(t, r)
        \/ HarvestCheck(t) \/ HarvestCommit(t)
        \/ Finish(t)
    \/ \E r \in Rects : Clear(r)
    \/ Place

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
TypeOK ==
    /\ size \in Sizes
    /\ plantings \subseteq Rects
    /\ placed \in BOOLEAN
    /\ pot \in {"whole", "cut", "removed"}
    /\ potLock \in Txs \cup {None}
    /\ areaLock \in Txs \cup {None}
    /\ \A t \in Txs :
        /\ tx[t].pc \in {"idle", "read", "checked", "write", "done", "refused"}
        /\ tx[t].op \in {None, "plant", "resize", "store", "removePot", "patchPot", "harvest"}

NoOverlap == \A a, b \in plantings : a # b => ~Overlap(a, b)
InsideBed == \A p \in plantings : Inside(p, size)
(* A bed in the shed has no plantings: none is hidden from the farm.          *)
StoredBedIsEmpty == ~placed => plantings = {}
(* The bed keeps the one pot that covers it, so it can always be planted.     *)
PotCoversBed == pot = "whole"
LocksHeldByWriters ==
    /\ potLock # None => tx[potLock].pc \in {"checked", "write"}
    /\ areaLock # None => tx[areaLock].op = "resize" /\ tx[areaLock].pc \in {"read", "checked", "write"}

(* A resize changes the bed and leaves every planting as it was.              *)
ResizeKeepsPlantings == [][size' # size => plantings' = plantings]_vars

(* A harvest that ends a planting ends a live one, so no planting is         *)
(* harvested to its end twice.                                                *)
HarvestFreesOnce ==
    [][\A t \in Txs :
        (tx[t].op = "harvest" /\ tx[t].pc = "write" /\ tx'[t].pc = "done")
            => tx[t].arg \in plantings]_vars

(* A request that holds what it needs goes on (weak fairness). One that waits *)
(* for a row lock gets it in the end, however often others take it first      *)
(* (strong fairness): PostgreSQL queues lock waiters in order. A request has  *)
(* one op, so its steps are never enabled together and each kind of step is   *)
(* one fairness condition: TLC's liveness check doubles with every condition. *)
Goes(t) ==
    \/ PlantCommit(t) \/ ResizeCommit(t) \/ StoreCommit(t) \/ HarvestCommit(t)
    \/ UnpotCheck(t) \/ Finish(t)
Waits(t) ==
    \/ PlantCheck(t) \/ ResizeCheck(t) \/ ResizeWrite(t) \/ StoreCheck(t) \/ HarvestCheck(t)
RequestsRun == \A t \in Txs : WF_vars(Goes(t)) /\ SF_vars(Waits(t))

EveryRequestEnds == RequestsRun => \A t \in Txs : tx[t].pc # "idle" ~> tx[t].pc = "idle"
=============================================================================
