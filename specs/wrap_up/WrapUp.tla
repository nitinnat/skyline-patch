------------------------------- MODULE WrapUp -------------------------------
(* The evening wrap-up card: wrap_up_due and mark_wrap_up_seen of            *)
(* backend/app/quests/wrap_up.py say when the day is due a summing up and    *)
(* record that it was seen, and useWrapUpCard of frontend/src/farm/WrapUp.tsx*)
(* hands it to the reward queue once the farm is free, or when "Sum up the   *)
(* day" asks for it. The page may stay open across days.                     *)
EXTENDS Integers

CONSTANTS MaxDay, MaxJobs

VARIABLES
    day,
    evening,    \* the garden's clock is past six in the evening
    open,       \* today's jobs still to answer
    answered,   \* today's jobs answered
    seenOn,     \* the day the card was last seen, on any device: gardens.wrap_up_on, 0 for never
    handedOn,   \* the day this page last handed the card over, 0 for never
    busy,       \* the farm is busy: a reward moment, a sheet, arranging
    shown,      \* how often today's card has come up by itself or used the day's showing: history
    act

vars == <<day, evening, open, answered, seenOn, handedOn, busy, shown, act>>

Due == seenOn # day /\ open = 0 /\ (answered > 0 \/ evening)

Init ==
    /\ day = 1
    /\ evening = FALSE
    /\ open = 0
    /\ answered = 0
    /\ seenOn = 0
    /\ handedOn = 0
    /\ busy = FALSE
    /\ shown = 0
    /\ act = [type |-> "init"]

Server == <<day, evening, open, answered>>

Job ==
    /\ open + answered < MaxJobs
    /\ open' = open + 1
    /\ act' = [type |-> "job"]
    /\ UNCHANGED <<day, evening, answered, seenOn, handedOn, busy, shown>>

Answer ==
    /\ open > 0
    /\ open' = open - 1
    /\ answered' = answered + 1
    /\ act' = [type |-> "answer"]
    /\ UNCHANGED <<day, evening, seenOn, handedOn, busy, shown>>

Evening ==
    /\ ~evening
    /\ evening' = TRUE
    /\ act' = [type |-> "evening"]
    /\ UNCHANGED <<day, open, answered, seenOn, handedOn, busy, shown>>

(* Midnight, with the page still open.                                      *)
NextDay ==
    /\ day < MaxDay
    /\ day' = day + 1
    /\ evening' = FALSE
    /\ open' = 0
    /\ answered' = 0
    /\ shown' = 0
    /\ act' = [type |-> "day"]
    /\ UNCHANGED <<seenOn, handedOn, busy>>

Busy(b) ==
    /\ busy # b
    /\ busy' = b
    /\ act' = [type |-> "busy", busy |-> b]
    /\ UNCHANGED <<day, evening, open, answered, seenOn, handedOn, shown>>

(* The card comes up by itself once the day is due and the farm is free, if *)
(* this page has not handed it over today, and is marked seen.               *)
AutoShow ==
    /\ Due /\ ~busy /\ handedOn # day
    /\ handedOn' = day
    /\ seenOn' = day
    /\ shown' = shown + 1
    /\ act' = [type |-> "auto"]
    /\ UNCHANGED <<day, evening, open, answered, busy>>

(* Today's All done card offers "Sum up the day" once every job is answered. *)
(* It shows the card at once. Only a card that was due is marked seen: one   *)
(* asked for again leaves the day's showing as it was.                       *)
SumUp ==
    /\ open = 0 /\ answered > 0
    /\ handedOn' = day
    /\ seenOn' = IF Due THEN day ELSE seenOn
    /\ shown' = IF Due THEN shown + 1 ELSE shown
    /\ act' = [type |-> "sumUp"]
    /\ UNCHANGED <<day, evening, open, answered, busy>>

Next == Job \/ Answer \/ Evening \/ NextDay \/ Busy(TRUE) \/ Busy(FALSE) \/ AutoShow \/ SumUp

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
TypeOK ==
    /\ day \in 1..MaxDay
    /\ evening \in BOOLEAN /\ busy \in BOOLEAN
    /\ open \in 0..MaxJobs /\ answered \in 0..MaxJobs
    /\ seenOn \in 0..MaxDay /\ handedOn \in 0..MaxDay

ShownOncePerDay == shown <= 1
SeenNeverAhead == seenOn <= day
(* The card never comes up by itself while a job is open, nor on a day with *)
(* none answered before the evening.                                         *)
NeverWhileOpen == [][act'.type = "auto" => open = 0 /\ (answered > 0 \/ evening)]_vars
(* Asking for the card again leaves the day's showing alone.                 *)
SumUpKeepsTheShowing == [][act'.type = "sumUp" /\ seenOn = day => seenOn' = seenOn /\ shown' = shown]_vars

(* The farm is free again in the end, and the page acts when it can.        *)
Settles == WF_vars(Busy(FALSE)) /\ SF_vars(AutoShow)
(* A day that is due is summed up, even on a page open since yesterday,    *)
(* unless a new job opens first.                                             *)
DueIsShown == Settles => [](Due /\ day = MaxDay => <>(seenOn = day \/ open > 0))
=============================================================================
