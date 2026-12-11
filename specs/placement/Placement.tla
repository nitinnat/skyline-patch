---------------------------- MODULE Placement ----------------------------
\* The placement reducer in frontend/src/farm/placement.ts: one piece at a time is lifted, aimed and saved,
\* outdoors and indoors. README.md says what is left out.
EXTENDS Naturals, FiniteSets

CONSTANTS Pieces, Spots, Quarters

Nowhere == "nowhere"
Nothing == 0
Session == {"lift", "aim", "save"}

VARIABLES
  kind,    \* idle, arranging, lift, aim or save
  picked,  \* the piece picked while arranging, or Nothing
  id,      \* the piece in hand, or Nothing
  turns,   \* its quarter turns
  at,      \* where its preview stands, or Nowhere
  fits,    \* whether it fits there
  none,    \* the scene looked and found no spot at all
  back,    \* the session returns to arranging
  act,     \* the step just taken
  origin,  \* history: the mode the session began in
  held     \* history: every piece taken in hand and not yet put down

vars == <<kind, picked, id, turns, at, fits, none, back, act, origin, held>>

TypeOK ==
  /\ kind \in {"idle", "arranging"} \cup Session
  /\ picked \in Pieces \cup {Nothing}
  /\ id \in Pieces \cup {Nothing}
  /\ turns \in 0..(Quarters - 1)
  /\ at \in Spots \cup {Nowhere}
  /\ fits \in BOOLEAN /\ none \in BOOLEAN /\ back \in BOOLEAN
  /\ origin \in {"idle", "arranging", "none"}
  /\ held \subseteq Pieces

Rest(mode, piece) ==
  /\ kind' = mode /\ picked' = piece
  /\ id' = Nothing /\ turns' = 0 /\ at' = Nowhere
  /\ fits' = FALSE /\ none' = FALSE /\ back' = FALSE
  /\ origin' = "none" /\ held' = {}

Init ==
  /\ kind = "idle" /\ picked = Nothing /\ id = Nothing /\ turns = 0 /\ at = Nowhere
  /\ fits = FALSE /\ none = FALSE /\ back = FALSE /\ origin = "none" /\ held = {}
  /\ act = [type |-> "init"]

Arrange == kind = "idle" /\ Rest("arranging", Nothing) /\ act' = [type |-> "arrange"]
Done == kind = "arranging" /\ Rest("idle", Nothing) /\ act' = [type |-> "done"]
Pick(piece) == kind = "arranging" /\ Rest("arranging", piece) /\ act' = [type |-> "pick", id |-> piece]

\* A new piece is taken in hand, to aim at once or, just bought in play, to rise off the shop first. From aim it
\* swaps with the one aimed, which is put down unsaved.
Start(piece, quarter, lift) ==
  /\ kind \in (IF lift THEN {"idle"} ELSE {"idle", "arranging", "aim"})
  /\ kind' = (IF lift THEN "lift" ELSE "aim")
  /\ picked' = Nothing /\ id' = piece /\ turns' = quarter
  /\ at' = Nowhere /\ fits' = FALSE /\ none' = FALSE
  /\ back' = (kind = "arranging" \/ (kind = "aim" /\ back))
  /\ origin' = IF kind = "aim" THEN origin ELSE kind
  /\ held' = (held \ {id}) \cup {piece}
  /\ act' = [type |-> "start", id |-> piece, turns |-> quarter, lift |-> lift]

Lifted ==
  /\ kind = "lift" /\ kind' = "aim" /\ act' = [type |-> "lifted"]
  /\ UNCHANGED <<picked, id, turns, at, fits, none, back, origin, held>>

Aim(spot, good) ==
  /\ kind = "aim"
  /\ at' = spot /\ fits' = (spot # Nowhere /\ good) /\ none' = (spot = Nowhere)
  /\ act' = [type |-> "aim", at |-> spot, fits |-> good]
  /\ UNCHANGED <<kind, picked, id, turns, back, origin, held>>

Turn ==
  /\ kind = "aim" /\ turns' = (turns + 1) % Quarters /\ act' = [type |-> "turn"]
  /\ UNCHANGED <<kind, picked, id, at, fits, none, back, origin, held>>

Place ==
  /\ kind = "aim" /\ at # Nowhere /\ fits
  /\ kind' = "save" /\ none' = FALSE /\ act' = [type |-> "place"]
  /\ UNCHANGED <<picked, id, turns, at, fits, back, origin, held>>

\* The server would not save the spot: aim again from it.
Refused ==
  /\ kind = "save" /\ kind' = "aim" /\ act' = [type |-> "refused"]
  /\ UNCHANGED <<picked, id, turns, at, fits, none, back, origin, held>>

After == IF back THEN Rest("arranging", id) ELSE Rest("idle", Nothing)
Placed == kind = "save" /\ After /\ act' = [type |-> "placed"]
Cancel == kind = "aim" /\ After /\ act' = [type |-> "cancel"]

Next ==
  \/ Arrange \/ Done \/ Lifted \/ Turn \/ Place \/ Refused \/ Placed \/ Cancel
  \/ \E piece \in Pieces \cup {Nothing} : Pick(piece)
  \/ \E piece \in Pieces, quarter \in 0..(Quarters - 1), lift \in BOOLEAN : Start(piece, quarter, lift)
  \/ \E spot \in Spots \cup {Nowhere}, good \in BOOLEAN : Aim(spot, good)

Spec == Init /\ [][Next]_vars

InSession == kind \in Session

OneHeld == Cardinality(held) <= 1 /\ held = (IF InSession THEN {id} ELSE {})
SavesAFit == kind = "save" => at # Nowhere /\ fits
BackRemembers == InSession => back = (origin = "arranging")
ShapeOK ==
  /\ InSession = (id # Nothing)
  /\ InSession = (origin # "none")
  /\ kind # "arranging" => picked = Nothing
  /\ kind = "lift" => at = Nowhere
  /\ none => kind = "aim" /\ at = Nowhere

OnlyPlaceSaves == [][kind' = "save" /\ kind # "save" => act'.type = "place"]_vars
SessionReturns == [][InSession /\ ~InSession' => kind' = origin /\ act'.type \in {"placed", "cancel"}]_vars

\* The lift animation ends, and the server answers every save.
Answers == WF_vars(Lifted) /\ WF_vars(Placed \/ Refused)
\* The owner, shown a piece that keeps not landing, presses Cancel in the end.
GivesUp == SF_vars(Cancel)

LiftEnds == Answers => ((kind = "lift") ~> (kind # "lift"))
SaveEnds == Answers => ((kind = "save") ~> (kind # "save"))
SessionEnds == Answers /\ GivesUp => (InSession ~> ~InSession)
=============================================================================
