------------------------------- MODULE Sheet -------------------------------
\* The snap reducer of a phone sheet in frontend/src/components/Sheet.tsx: it rests where the owner snapped it, dips
\* to the lowest point while a reward plays out above it, and a step that needs the whole sheet raises it.
\* README.md says what is left out.
CONSTANTS Points, Lowest, Full

None == "none"

VARIABLES
  kind,    \* resting, raised or dipped
  at,      \* the snap point it rests at, or goes back to
  lifted,  \* dipped while a step holds it raised
  flight,  \* dipped for a coin flight
  visits,  \* dipped for quest visits
  act,     \* the step just taken
  up,      \* history: a step raised the sheet and has not ended
  owed     \* history: the point that step must give back, or None once the owner snapped

vars == <<kind, at, lifted, flight, visits, act, up, owed>>

TypeOK ==
  /\ kind \in {"resting", "raised", "dipped"}
  /\ at \in Points
  /\ lifted \in BOOLEAN /\ flight \in BOOLEAN /\ visits \in BOOLEAN /\ up \in BOOLEAN
  /\ owed \in Points \cup {None}

Init ==
  /\ kind = "resting" /\ at \in Points
  /\ lifted = FALSE /\ flight = FALSE /\ visits = FALSE /\ up = FALSE /\ owed = None
  /\ act = [type |-> "init"]

\* The point the sheet stands at on screen.
Shown == IF kind = "dipped" THEN Lowest ELSE IF kind = "raised" THEN Full ELSE at

\* The owner drags the sheet to a point. This wins over any dip or raise.
Snap(to) ==
  /\ kind' = "resting" /\ at' = to
  /\ lifted' = FALSE /\ flight' = FALSE /\ visits' = FALSE
  /\ owed' = None /\ UNCHANGED up
  /\ act' = [type |-> "snap", to |-> to]

\* A step that needs the whole sheet appears. It ends any dip.
Raise ==
  /\ kind' = "raised" /\ lifted' = FALSE /\ flight' = FALSE /\ visits' = FALSE
  /\ up' = TRUE /\ owed' = at /\ UNCHANGED at
  /\ act' = [type |-> "raise"]

\* That step is gone.
Lower ==
  /\ up
  /\ kind' = (IF kind = "raised" THEN "resting" ELSE kind)
  /\ lifted' = FALSE
  /\ up' = FALSE /\ owed' = None /\ UNCHANGED <<at, flight, visits>>
  /\ act' = [type |-> "lower"]

Dips ==
  /\ kind' = "dipped"
  /\ lifted' = (IF kind = "dipped" THEN lifted ELSE kind = "raised")
  /\ UNCHANGED <<at, up, owed>>

\* A reward: the sheet dips for the coin flight.
Dip == Dips /\ flight' = TRUE /\ visits' = (kind = "dipped" /\ visits) /\ act' = [type |-> "dip"]
\* A quest visit is waiting: the sheet dips until the queue drains.
VisitsOn ==
  /\ Dips /\ visits' = TRUE /\ flight' = (kind = "dipped" /\ flight)
  /\ act' = [type |-> "visits", pending |-> TRUE]

Ends ==
  /\ kind' = (IF flight' \/ visits' THEN "dipped" ELSE IF lifted THEN "raised" ELSE "resting")
  /\ lifted' = (lifted /\ kind' = "dipped")
  /\ UNCHANGED <<at, up, owed>>

\* The coin flight's timer, which runs only while the sheet is dipped for a flight.
Rise == flight /\ flight' = FALSE /\ UNCHANGED visits /\ Ends /\ act' = [type |-> "rise"]
VisitsOff ==
  /\ visits /\ visits' = FALSE /\ UNCHANGED flight /\ Ends
  /\ act' = [type |-> "visits", pending |-> FALSE]

Next ==
  \/ Raise \/ Lower \/ Dip \/ VisitsOn \/ Rise \/ VisitsOff
  \/ \E to \in Points : Snap(to)

Spec == Init /\ [][Next]_vars

DipHasCause == (kind = "dipped") = (flight \/ visits)
RaisedIsHeld == (kind = "raised" \/ lifted) => up
LiftedIsDipped == lifted => kind = "dipped"
RaiseRemembers == owed # None => up /\ at = owed /\ (kind = "raised" \/ lifted)

LowerReturns == [][up /\ ~up' /\ owed # None => at' = owed /\ kind' # "raised" /\ ~lifted']_vars
DipReturns ==
  [][kind = "dipped" /\ kind' # "dipped" =>
       \/ at' = at /\ kind' = (IF lifted THEN "raised" ELSE "resting")
       \/ act'.type \in {"raise", "snap"}]_vars

\* The flight timer fires.
TimerFires == WF_vars(Rise)
\* The quest queue drains, which specs/round proves of the round that fills it.
QueueDrains == WF_vars(VisitsOff)
\* A step that raised the sheet ends.
StepEnds == WF_vars(Lower)

FlightEnds == TimerFires => (flight ~> ~flight)
VisitsEnd == QueueDrains => (visits ~> ~visits)
RaiseEnds == StepEnds => (up ~> ~up)
=============================================================================
