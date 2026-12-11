------------------------------ MODULE Pairing ------------------------------
(* The pairing challenge of backend/app/pairing: one at a time, with a typed *)
(* code and a QR token, either of which pairs one device before it expires.  *)
(* The server handles one pairing request at a time, so every step is atomic.*)
EXTENDS Naturals, FiniteSets

CONSTANTS
    Devices,
    Life,           \* ticks a challenge lasts
    MaxTime,
    MaxChallenges,
    WrongGuesses    \* wrong typed codes that burn the code

VARIABLES
    now,
    challenge,   \* the number of the latest challenge; 0 before the first
    codeLive,    \* the typed code has not been used, burned or replaced
    tokenLive,   \* the QR token has not been used or replaced
    expires,
    wrong,       \* wrong typed codes since the challenge was issued
    paired,      \* the devices each challenge has paired
    act          \* the step just taken

vars == <<now, challenge, codeLive, tokenLive, expires, wrong, paired, act>>

Challenges == 1..MaxChallenges
Open == tokenLive /\ now < expires

Init ==
    /\ now = 0
    /\ challenge = 0
    /\ codeLive = FALSE
    /\ tokenLive = FALSE
    /\ expires = 0
    /\ wrong = 0
    /\ paired = [c \in Challenges |-> {}]
    /\ act = [type |-> "init"]

(* Only the laptop issues a challenge, and a new one replaces the last.       *)
Issue ==
    /\ challenge < MaxChallenges
    /\ now + Life <= MaxTime
    /\ challenge' = challenge + 1
    /\ codeLive' = TRUE
    /\ tokenLive' = TRUE
    /\ expires' = now + Life
    /\ wrong' = 0
    /\ act' = [type |-> "issue"]
    /\ UNCHANGED <<now, paired>>

Pair(d, by) ==
    /\ act' = [type |-> by, device |-> d]
    /\ paired' = [paired EXCEPT ![challenge] = @ \cup {d}]
    /\ codeLive' = FALSE
    /\ tokenLive' = FALSE
    /\ expires' = 0
    /\ UNCHANGED <<now, challenge, wrong>>

PairByCode(d) == Open /\ codeLive /\ Pair(d, "code")
PairByToken(d) == Open /\ Pair(d, "token")

(* A wrong typed code counts against the code, and enough of them burn it.    *)
(* The token still works. A wrong token changes nothing.                      *)
WrongCode ==
    /\ Open /\ codeLive
    /\ wrong' = wrong + 1
    /\ codeLive' = (wrong + 1 < WrongGuesses)
    /\ act' = [type |-> "wrong_code"]
    /\ UNCHANGED <<now, challenge, tokenLive, expires, paired>>

Tick ==
    /\ now < MaxTime
    /\ now' = now + 1
    /\ act' = [type |-> "tick"]
    /\ UNCHANGED <<challenge, codeLive, tokenLive, expires, wrong, paired>>

Next ==
    \/ Issue
    \/ \E d \in Devices : PairByCode(d) \/ PairByToken(d)
    \/ WrongCode
    \/ Tick

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------

TypeOK ==
    /\ now \in 0..MaxTime
    /\ challenge \in 0..MaxChallenges
    /\ codeLive \in BOOLEAN /\ tokenLive \in BOOLEAN
    /\ expires \in 0..MaxTime
    /\ wrong \in 0..WrongGuesses
    /\ paired \in [Challenges -> SUBSET Devices]

SingleUse == \A c \in Challenges : Cardinality(paired[c]) <= 1
UsedMeansClosed == challenge > 0 /\ paired[challenge] # {} => ~tokenLive /\ ~codeLive
CodeNeverOutlivesToken == codeLive => tokenLive
BurnedCodeIsDead == wrong >= WrongGuesses => ~codeLive
OnlyIssuedChallengesPair == \A c \in Challenges : c > challenge => paired[c] = {}

(* A device is paired only by the open challenge, and never after its time.   *)
PairsOnlyWhileOpen ==
    [][paired' # paired => Open /\ paired' = [paired EXCEPT ![challenge] = @ \cup paired'[challenge]]]_vars
ReplacedChallengesStayShut ==
    [][\A c \in Challenges : c < challenge => paired'[c] = paired[c]]_vars

(* A challenge that has shut never opens again.                               *)
ShutForGood == [][\A c \in Challenges : challenge = c /\ ~Open /\ challenge' = c => ~Open']_vars

(* Time passes. Nothing else is assumed: nobody has to pair.                  *)
EveryChallengeCloses ==
    WF_vars(Tick) => \A c \in Challenges : (challenge = c /\ Open) ~> ~(challenge = c /\ Open)
=============================================================================
