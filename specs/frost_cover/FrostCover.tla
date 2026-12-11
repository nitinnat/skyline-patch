---------------------------- MODULE FrostCover ----------------------------
\* The frost cloth on one raised bed, from FrostCovers in frontend/src/beds/frostCover.ts: it unrolls when the bed is
\* sheltered and rolls back when it is brought out. README.md says what is left out.
EXTENDS Naturals

CONSTANT Full  \* `shown` when the cloth is fully unrolled; 0 is rolled away, anything between is part way

VARIABLES
  mode,     \* unseen (no cover built yet), off, covering, on or uncovering
  shown,    \* how far the cloth is unrolled
  reduced,  \* the owner asks for reduced motion
  act       \* the step just taken

vars == <<mode, shown, reduced, act>>

Moving == {"covering", "uncovering"}
Sheltering == {"covering", "on"}

TypeOK ==
  /\ mode \in {"unseen", "off", "on"} \cup Moving
  /\ shown \in 0..Full
  /\ reduced \in BOOLEAN

Init == mode = "unseen" /\ shown = 0 /\ reduced \in BOOLEAN /\ act = [type |-> "init"]

Rest(sheltered) == mode' = (IF sheltered THEN "on" ELSE "off") /\ shown' = (IF sheltered THEN Full ELSE 0)

\* A build draws the bed. A bed seen for the first time shows its cover as it is. A change of shelter eases the cloth
\* on or off from wherever it has got to, or sets it at once under reduced motion.
Place(sheltered) ==
  /\ UNCHANGED reduced
  /\ act' = [type |-> "place", sheltered |-> sheltered]
  /\ IF mode = "unseen" THEN Rest(sheltered)
     ELSE /\ sheltered # (mode \in Sheltering)
          /\ IF reduced THEN Rest(sheltered)
             ELSE mode' = (IF sheltered THEN "covering" ELSE "uncovering") /\ UNCHANGED shown

Goal == IF mode = "covering" THEN Full ELSE 0

\* An early frame moves the cloth part of the way. A roll with nowhere to go ends on its first frame.
Frame ==
  /\ mode \in Moving
  /\ UNCHANGED reduced
  /\ act' = [type |-> "frame"]
  /\ IF shown = Goal THEN Rest(mode = "covering")
     ELSE shown = Full - Goal /\ shown' \in 1..(Full - 1) /\ UNCHANGED mode

\* The frame at or past the end of the roll settles it.
Finish == mode \in Moving /\ Rest(mode = "covering") /\ UNCHANGED reduced /\ act' = [type |-> "finish"]

\* The bed is gone, and its cover is freed.
Sweep == mode # "unseen" /\ mode' = "unseen" /\ shown' = 0 /\ UNCHANGED reduced /\ act' = [type |-> "sweep"]

SetMotion == reduced' = ~reduced /\ UNCHANGED <<mode, shown>> /\ act' = [type |-> "motion", reduced |-> reduced']

Next == Frame \/ Finish \/ Sweep \/ SetMotion \/ \E sheltered \in BOOLEAN : Place(sheltered)

Spec == Init /\ [][Next]_vars

Rolling == mode \in Moving

SettledShape == (mode \in {"off", "unseen"} => shown = 0) /\ (mode = "on" => shown = Full)

\* The cloth goes on through covering and comes off through uncovering, unless reduced motion sets it at once.
InOrder ==
  [][/\ mode = "off" /\ mode' = "on" => reduced
     /\ mode = "on" /\ mode' = "off" => reduced
     /\ mode' = "covering" /\ mode # mode' => mode \in {"off", "uncovering"}
     /\ mode' = "uncovering" /\ mode # mode' => mode \in {"on", "covering"}]_vars
\* Under reduced motion no roll ever starts: a change of shelter lands settled.
ReducedSkips == [][reduced /\ mode' # mode => mode' \notin Moving]_vars

\* Frames keep coming while a cloth is rolling, so the frame that ends the roll arrives. A roll lasts at most 0.55 s,
\* so this fails only if the owner flips the shelter faster than that for ever.
FramesCome == WF_vars(Finish)

NeverStuck == FramesCome => (Rolling ~> ~Rolling)
=============================================================================
