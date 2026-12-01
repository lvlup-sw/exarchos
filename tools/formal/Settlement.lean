/-!
# Obligation-level settlement: core model

Ground truth (`World`) is abstract. A `Capsule` holds the extracted obligations and
binds each to a pinned executable check or to nothing. Settlement gives a three-valued
verdict per obligation and clears only when every capsule obligation passes.

Each hypothesis of a theorem below is a quantity that a benchmark must estimate.
The model is not the product. Nothing compares it with `src/verbs/settle/`.
-/

namespace Settlement

/-- Ground truth. Nothing computes it. -/
structure World (Impl Obl : Type) where
  /-- The implementation satisfies the obligation. -/
  sat : Obl → Impl → Prop
  /-- The design artifact really carries the obligation. -/
  inDesign : Obl → Prop

/-- What a capsule binds to one obligation. -/
inductive Binding (Impl : Type) where
  | checked (run : Impl → Bool)
  | unwitnessed

/-- The output of decompose and prepare. -/
structure Capsule (Impl Obl : Type) where
  has : Obl → Prop
  bind : Obl → Binding Impl

inductive Verdict where
  | pass
  | fail
  | unwitnessed
  deriving DecidableEq, Repr

variable {Impl Obl : Type}

def verdict (c : Capsule Impl Obl) (o : Obl) (i : Impl) : Verdict :=
  match c.bind o with
  | .checked run => if run i then .pass else .fail
  | .unwitnessed => .unwitnessed

theorem verdict_pass_iff (c : Capsule Impl Obl) (o : Obl) (i : Impl) :
    verdict c o i = .pass ↔ ∃ run, c.bind o = .checked run ∧ run i = true := by
  cases h : c.bind o with
  | checked run => cases hr : run i <;> simp [verdict, h, hr]
  | unwitnessed => simp [verdict, h]

theorem verdict_fail_iff (c : Capsule Impl Obl) (o : Obl) (i : Impl) :
    verdict c o i = .fail ↔ ∃ run, c.bind o = .checked run ∧ run i = false := by
  cases h : c.bind o with
  | checked run => cases hr : run i <;> simp [verdict, h, hr]
  | unwitnessed => simp [verdict, h]

/-! ## Decisions -/

/-- Strict policy: clear only when every capsule obligation passes. -/
def Clears (c : Capsule Impl Obl) (i : Impl) : Prop :=
  ∀ o, c.has o → verdict c o i = .pass

/-- A hold names one capsule obligation whose check failed. -/
def Holds (c : Capsule Impl Obl) (o : Obl) (i : Impl) : Prop :=
  c.has o ∧ verdict c o i = .fail

def Conforms (w : World Impl Obl) (i : Impl) : Prop :=
  ∀ o, w.inDesign o → w.sat o i

/-! ## Assumptions about checks -/

/-- The check never fails an implementation that satisfies the obligation. -/
def SoundBinding (w : World Impl Obl) (c : Capsule Impl Obl) (o : Obl) : Prop :=
  ∀ run, c.bind o = .checked run → ∀ i, w.sat o i → run i = true

/-- Inside the fault class `F`, the check passes only satisfying implementations. -/
def AdequateOn (F : Impl → Prop) (w : World Impl Obl) (c : Capsule Impl Obl) (o : Obl) : Prop :=
  ∀ run, c.bind o = .checked run → ∀ i, F i → run i = true → w.sat o i

/-! ## Error events -/

def Missed (w : World Impl Obl) (c : Capsule Impl Obl) (o : Obl) : Prop :=
  w.inDesign o ∧ ¬ c.has o

def Invented (w : World Impl Obl) (c : Capsule Impl Obl) (o : Obl) : Prop :=
  c.has o ∧ ¬ w.inDesign o

def Survives (w : World Impl Obl) (c : Capsule Impl Obl) (o : Obl) (i : Impl) : Prop :=
  c.has o ∧ verdict c o i = .pass ∧ ¬ w.sat o i

def FalseAlarm (w : World Impl Obl) (c : Capsule Impl Obl) (o : Obl) (i : Impl) : Prop :=
  c.has o ∧ verdict c o i = .fail ∧ w.sat o i

/-! ## 1. The observation limit (the pilot result) -/

/--
A decision that reads only an observation cannot separate two implementations with
the same observation. If one conforms and the other does not, the decision is wrong
on at least one of them.
-/
theorem observation_limit {Ω : Type} (w : World Impl Obl) (obs : Impl → Ω) (clear : Ω → Bool)
    (i j : Impl) (hobs : obs i = obs j) (hi : Conforms w i) (hj : ¬ Conforms w j) :
    (clear (obs i) = false ∧ Conforms w i) ∨ (clear (obs j) = true ∧ ¬ Conforms w j) := by
  cases h : clear (obs i) with
  | false => exact Or.inl ⟨rfl, hi⟩
  | true =>
    refine Or.inr ⟨?_, hj⟩
    rw [← hobs]
    exact h

/-! ## 2. Dominance -/

/-- `c₂` keeps every obligation of `c₁` with the same binding. It can add more. -/
def Extends (c₁ c₂ : Capsule Impl Obl) : Prop :=
  ∀ o, c₁.has o → c₂.has o ∧ c₂.bind o = c₁.bind o

/-- Adding obligations or checks never clears something the smaller capsule held. -/
theorem clears_antitone {c₁ c₂ : Capsule Impl Obl} (h : Extends c₁ c₂) (i : Impl) :
    Clears c₂ i → Clears c₁ i := by
  intro hc o ho
  obtain ⟨h2, hb⟩ := h o ho
  have hv : verdict c₁ o i = verdict c₂ o i := by
    unfold verdict
    rw [hb]
  rw [hv]
  exact hc o h2

/-! ## 3. Localization and 4. no false hold -/

/-- A hold from a sound check names an obligation that is truly violated. -/
theorem hold_localizes (w : World Impl Obl) (c : Capsule Impl Obl) (o : Obl) (i : Impl)
    (hs : SoundBinding w c o) (h : Holds c o i) : ¬ w.sat o i := by
  intro hsat
  obtain ⟨run, hb, hr⟩ := (verdict_fail_iff c o i).mp h.2
  have ht := hs run hb i hsat
  rw [ht] at hr
  cases hr

/-- With sound checks and no invented obligation, a conforming implementation is never held. -/
theorem no_false_hold (w : World Impl Obl) (c : Capsule Impl Obl) (i : Impl)
    (hs : ∀ o, c.has o → SoundBinding w c o)
    (hp : ∀ o, c.has o → w.inDesign o)
    (hc : Conforms w i) (o : Obl) : ¬ Holds c o i := by
  intro h
  exact hold_localizes w c o i (hs o h.1) h (hc o (hp o h.1))

/-! ## 5. Conditional clearance -/

/--
With complete extraction and checks adequate on the fault class `F`, a clearance of an
implementation in `F` implies that it conforms.
-/
theorem clear_implies_conforms (F : Impl → Prop) (w : World Impl Obl) (c : Capsule Impl Obl)
    (i : Impl)
    (hrecall : ∀ o, w.inDesign o → c.has o)
    (hadq : ∀ o, c.has o → AdequateOn F w c o)
    (hF : F i) (hc : Clears c i) : Conforms w i := by
  intro o ho
  have hin := hrecall o ho
  obtain ⟨run, hb, hr⟩ := (verdict_pass_iff c o i).mp (hc o hin)
  exact hadq o hin run hb i hF hr

/-- Under the strict policy an unwitnessed capsule obligation blocks every clearance. -/
theorem unwitnessed_blocks_clear (c : Capsule Impl Obl) (o : Obl)
    (ho : c.has o) (hb : c.bind o = .unwitnessed) (i : Impl) : ¬ Clears c i := by
  intro hc
  have hv := hc o ho
  simp [verdict, hb] at hv

/-! ## 6. Error decomposition -/

/-- Every false clearance has a violated design obligation that was missed or that survived its check. -/
theorem falseClear_decomp (w : World Impl Obl) (c : Capsule Impl Obl) (i : Impl)
    (hc : Clears c i) (hn : ¬ Conforms w i) :
    ∃ o, w.inDesign o ∧ ¬ w.sat o i ∧ (Missed w c o ∨ Survives w c o i) := by
  apply Classical.byContradiction
  intro hne
  apply hn
  intro o hd
  apply Classical.byContradiction
  intro hns
  apply hne
  refine ⟨o, hd, hns, ?_⟩
  cases Classical.em (c.has o) with
  | inl hh => exact Or.inr ⟨hh, hc o hh, hns⟩
  | inr hh => exact Or.inl ⟨hd, hh⟩

/-- Every hold of a conforming implementation is an invented obligation or a false alarm. -/
theorem falseHold_decomp (w : World Impl Obl) (c : Capsule Impl Obl) (o : Obl) (i : Impl)
    (hc : Conforms w i) (h : Holds c o i) : Invented w c o ∨ FalseAlarm w c o i := by
  cases Classical.em (w.inDesign o) with
  | inl hd => exact Or.inr ⟨h.1, h.2, hc o hd⟩
  | inr hd => exact Or.inl ⟨h.1, hd⟩

/-- A false alarm is a witness that the check is unsound. -/
theorem falseAlarm_unsound (w : World Impl Obl) (c : Capsule Impl Obl) (o : Obl) (i : Impl)
    (h : FalseAlarm w c o i) : ¬ SoundBinding w c o :=
  fun hs => hold_localizes w c o i hs ⟨h.1, h.2.1⟩ h.2.2

/-! ## 7. The extraction ceiling -/

/-- No binding can hold on an obligation that extraction missed. -/
theorem missed_never_holds (w : World Impl Obl) (c : Capsule Impl Obl) (o : Obl)
    (h : Missed w c o) (i : Impl) : ¬ Holds c o i :=
  fun hh => h.2 hh.1

/-- A capsule with the same obligations misses the same ones, whatever it binds. -/
theorem rebinding_keeps_misses (w : World Impl Obl) (c c' : Capsule Impl Obl) (o : Obl)
    (hsame : ∀ o, c'.has o ↔ c.has o) (h : Missed w c o) : Missed w c' o :=
  ⟨h.1, fun hh => h.2 ((hsame o).mp hh)⟩

/-! ## 8. The accounting bound on a finite sample -/

section Counting

open Classical

/-- One benchmark row: a design with its ground truth, its capsule, and a candidate. -/
structure Case (Impl Obl : Type) where
  world : World Impl Obl
  capsule : Capsule Impl Obl
  impl : Impl

def Case.falseClear (x : Case Impl Obl) : Prop :=
  Clears x.capsule x.impl ∧ ¬ Conforms x.world x.impl

def Case.hasViolatedMiss (x : Case Impl Obl) : Prop :=
  ∃ o, Missed x.world x.capsule o ∧ ¬ x.world.sat o x.impl

def Case.hasSurvivor (x : Case Impl Obl) : Prop :=
  ∃ o, Survives x.world x.capsule o x.impl

theorem countP_le_add {α : Type} (p q r : α → Bool)
    (h : ∀ x, p x = true → q x = true ∨ r x = true) (l : List α) :
    l.countP p ≤ l.countP q + l.countP r := by
  induction l with
  | nil => simp
  | cons x xs ih =>
    have hx := h x
    simp only [List.countP_cons]
    cases hp : p x <;> cases hq : q x <;> cases hr : r x <;> simp_all <;> omega

/--
On any sample, the number of false clearances is at most the number of rows with a
violated missed obligation plus the number of rows with a surviving check.
-/
theorem falseClear_count_bound (l : List (Case Impl Obl)) :
    l.countP (fun x => decide x.falseClear)
      ≤ l.countP (fun x => decide x.hasViolatedMiss)
        + l.countP (fun x => decide x.hasSurvivor) := by
  apply countP_le_add
  intro x hx
  have hfc : x.falseClear := of_decide_eq_true hx
  obtain ⟨o, _, hns, hcase⟩ := falseClear_decomp x.world x.capsule x.impl hfc.1 hfc.2
  cases hcase with
  | inl hm => exact Or.inl (decide_eq_true ⟨o, hm, hns⟩)
  | inr hs => exact Or.inr (decide_eq_true ⟨o, hs⟩)

end Counting

/-! ## 9. Disagreement between independent checks -/

/-- The check never fails an implementation that has the meaning `s`. -/
def SoundFor (s : Impl → Prop) (run : Impl → Bool) : Prop :=
  ∀ i, s i → run i = true

/-- Inside the class `F`, the check passes only implementations that have the meaning `s`. -/
def AdequateFor (F : Impl → Prop) (s : Impl → Prop) (run : Impl → Bool) : Prop :=
  ∀ i, F i → run i = true → s i

/-- Two checks that are sound and adequate for one meaning agree on each implementation in the class. -/
theorem agree_of_sound_adequate (F s : Impl → Prop) (r₁ r₂ : Impl → Bool)
    (h1s : SoundFor s r₁) (h1a : AdequateFor F s r₁)
    (h2s : SoundFor s r₂) (h2a : AdequateFor F s r₂)
    (i : Impl) (hF : F i) : r₁ i = r₂ i := by
  cases h1 : r₁ i <;> cases h2 : r₂ i
  · rfl
  · have h := h1s i (h2a i hF h2)
    rw [h1] at h
    cases h
  · have h := h2s i (h1a i hF h1)
    rw [h2] at h
    cases h
  · rfl

/--
One implementation on which two checks differ is a certificate. No single meaning makes
both checks sound and adequate. The authors read the obligation differently, or a check is wrong.
-/
theorem disagreement_certifies (F : Impl → Prop) (r₁ r₂ : Impl → Bool) (i : Impl)
    (hF : F i) (hd : r₁ i ≠ r₂ i) :
    ¬ ∃ s, SoundFor s r₁ ∧ AdequateFor F s r₁ ∧ SoundFor s r₂ ∧ AdequateFor F s r₂ := by
  intro ⟨s, h1s, h1a, h2s, h2a⟩
  exact hd (agree_of_sound_adequate F s r₁ r₂ h1s h1a h2s h2a i hF)

/-! ## 10. Precision of a design -/

/-- `w'` is at least as precise as `w`: it admits no implementation that `w` rejects. -/
def Refines (w' w : World Impl Obl) : Prop :=
  ∀ i, Conforms w' i → Conforms w i

/-- A design that keeps each obligation with its meaning, and adds more, is a refinement. -/
theorem refines_of_more_obligations (w w' : World Impl Obl)
    (hkeep : ∀ o, w.inDesign o → w'.inDesign o)
    (hsame : ∀ o i, w.inDesign o → (w'.sat o i ↔ w.sat o i)) : Refines w' w := by
  intro i hc o ho
  exact (hsame o i ho).mp (hc o (hkeep o ho))

/--
A refinement is strict when a witness exists: an implementation that the first design
admits and the refined design rejects. The witness is the content of a resolved ambiguity.
-/
def StrictlyRefines (w' w : World Impl Obl) : Prop :=
  Refines w' w ∧ ∃ i, Conforms w i ∧ ¬ Conforms w' i

/-- A strict refinement is not refined back by the first design. -/
theorem strict_not_symmetric (w w' : World Impl Obl) (h : StrictlyRefines w' w) : ¬ Refines w w' := by
  intro hback
  obtain ⟨_, i, hi, hni⟩ := h
  exact hni (hback i hi)

/-! ## 11. A policy with waivers -/

/-- A policy that does not require a pass from a waived obligation. -/
def ClearsWith (waived : Obl → Prop) (c : Capsule Impl Obl) (i : Impl) : Prop :=
  ∀ o, c.has o → ¬ waived o → verdict c o i = .pass

def WaivedViolation (w : World Impl Obl) (c : Capsule Impl Obl) (waived : Obl → Prop)
    (o : Obl) (i : Impl) : Prop :=
  c.has o ∧ waived o ∧ ¬ w.sat o i

/-- The strict policy is the policy with no waiver. -/
theorem clearsWith_none_iff (c : Capsule Impl Obl) (i : Impl) :
    ClearsWith (fun _ => False) c i ↔ Clears c i :=
  ⟨fun h o ho => h o ho (fun hf => hf), fun h o ho _ => h o ho⟩

/-- Each clearance of the strict policy is a clearance of a policy with waivers. -/
theorem clearsWith_of_clears (waived : Obl → Prop) (c : Capsule Impl Obl) (i : Impl)
    (h : Clears c i) : ClearsWith waived c i :=
  fun o ho _ => h o ho

/-- With waivers, a false clearance has a third cause: a waived obligation that is violated. -/
theorem falseClearWith_decomp (w : World Impl Obl) (c : Capsule Impl Obl) (waived : Obl → Prop)
    (i : Impl) (hc : ClearsWith waived c i) (hn : ¬ Conforms w i) :
    ∃ o, w.inDesign o ∧ ¬ w.sat o i ∧
      (Missed w c o ∨ Survives w c o i ∨ WaivedViolation w c waived o i) := by
  apply Classical.byContradiction
  intro hne
  apply hn
  intro o hd
  apply Classical.byContradiction
  intro hns
  apply hne
  refine ⟨o, hd, hns, ?_⟩
  cases Classical.em (c.has o) with
  | inr hh => exact Or.inl ⟨hd, hh⟩
  | inl hh =>
    cases Classical.em (waived o) with
    | inl hw => exact Or.inr (Or.inr ⟨hh, hw, hns⟩)
    | inr hw => exact Or.inr (Or.inl ⟨hh, hc o hh hw, hns⟩)

/-! ### The accounting bound with waivers -/

section CountingWithWaivers

open Classical

/-- One benchmark row under a policy with waivers. -/
structure CaseWith (Impl Obl : Type) where
  world : World Impl Obl
  capsule : Capsule Impl Obl
  waived : Obl → Prop
  impl : Impl

def CaseWith.falseClear (x : CaseWith Impl Obl) : Prop :=
  ClearsWith x.waived x.capsule x.impl ∧ ¬ Conforms x.world x.impl

def CaseWith.hasViolatedMiss (x : CaseWith Impl Obl) : Prop :=
  ∃ o, Missed x.world x.capsule o ∧ ¬ x.world.sat o x.impl

def CaseWith.hasSurvivor (x : CaseWith Impl Obl) : Prop :=
  ∃ o, Survives x.world x.capsule o x.impl

def CaseWith.hasWaivedViolation (x : CaseWith Impl Obl) : Prop :=
  ∃ o, WaivedViolation x.world x.capsule x.waived o x.impl

theorem countP_le_add3 {α : Type} (p q r s : α → Bool)
    (h : ∀ x, p x = true → q x = true ∨ r x = true ∨ s x = true) (l : List α) :
    l.countP p ≤ l.countP q + l.countP r + l.countP s := by
  induction l with
  | nil => simp
  | cons x xs ih =>
    have hx := h x
    simp only [List.countP_cons]
    cases hp : p x <;> cases hq : q x <;> cases hr : r x <;> cases hs : s x <;>
      simp_all <;> omega

/--
On any sample scored under a policy with waivers, the number of false clearances is at
most the number of rows with a violated missed obligation, plus the number of rows with
a surviving check, plus the number of rows with a violated waived obligation.
-/
theorem falseClearWith_count_bound (l : List (CaseWith Impl Obl)) :
    l.countP (fun x => decide x.falseClear)
      ≤ l.countP (fun x => decide x.hasViolatedMiss)
        + l.countP (fun x => decide x.hasSurvivor)
        + l.countP (fun x => decide x.hasWaivedViolation) := by
  apply countP_le_add3
  intro x hx
  have hfc : x.falseClear := of_decide_eq_true hx
  obtain ⟨o, _, hns, hcase⟩ :=
    falseClearWith_decomp x.world x.capsule x.waived x.impl hfc.1 hfc.2
  cases hcase with
  | inl hm => exact Or.inl (decide_eq_true ⟨o, hm, hns⟩)
  | inr h2 =>
    cases h2 with
    | inl hs => exact Or.inr (Or.inl (decide_eq_true ⟨o, hs⟩))
    | inr hw => exact Or.inr (Or.inr (decide_eq_true ⟨o, hw⟩))

end CountingWithWaivers

/-! ## 12. Several checks for one obligation -/

/-- The conjunction of two checks. -/
def both (r₁ r₂ : Impl → Bool) : Impl → Bool :=
  fun i => r₁ i && r₂ i

/-- Two sound checks give a sound conjunction. -/
theorem sound_both (s : Impl → Prop) (r₁ r₂ : Impl → Bool)
    (h1 : SoundFor s r₁) (h2 : SoundFor s r₂) : SoundFor s (both r₁ r₂) := by
  intro i hs
  simp [both, h1 i hs, h2 i hs]

/-- One adequate check makes the conjunction adequate. -/
theorem adequate_both_left (F s : Impl → Prop) (r₁ r₂ : Impl → Bool)
    (h1 : AdequateFor F s r₁) : AdequateFor F s (both r₁ r₂) := by
  intro i hF h
  have h' : r₁ i = true ∧ r₂ i = true := by
    simpa [both] using h
  exact h1 i hF h'.1

/-- One unsound check makes the conjunction unsound. -/
theorem unsound_both_left (s : Impl → Prop) (r₁ r₂ : Impl → Bool)
    (h1 : ¬ SoundFor s r₁) : ¬ SoundFor s (both r₁ r₂) := by
  intro hb
  apply h1
  intro i hs
  have h' : r₁ i = true ∧ r₂ i = true := by
    simpa [both] using hb i hs
  exact h'.1

/-! ## 13. Divergence of candidates and answers of the approver -/

section Behaviour

variable {In Out : Type}

/-- The design does not fix the output at `x`: two conforming implementations differ there. -/
def Underdetermined (w : World Impl Obl) (beh : Impl → In → Out) (x : In) : Prop :=
  ∃ a b, Conforms w a ∧ Conforms w b ∧ beh a x ≠ beh b x

/--
Two candidates that differ at an input show a defect or an ambiguity. One of them does
not conform, or the design does not fix the output there.
-/
theorem divergence_dichotomy (w : World Impl Obl) (beh : Impl → In → Out) (i j : Impl) (x : In)
    (hd : beh i x ≠ beh j x) :
    ¬ Conforms w i ∨ ¬ Conforms w j ∨ Underdetermined w beh x := by
  cases Classical.em (Conforms w i) with
  | inr hi => exact Or.inl hi
  | inl hi =>
    cases Classical.em (Conforms w j) with
    | inr hj => exact Or.inr (Or.inl hj)
    | inl hj => exact Or.inr (Or.inr ⟨i, j, hi, hj, hd⟩)

/-- The candidates that the answer `y` at the input `x` keeps. -/
def Keeps (beh : Impl → In → Out) (x : In) (y : Out) (i : Impl) : Prop :=
  beh i x = y

/-- The answer is correct for the intent: each intended implementation gives it. -/
def CorrectAnswer (intended : Impl → Prop) (beh : Impl → In → Out) (x : In) (y : Out) : Prop :=
  ∀ i, intended i → beh i x = y

/-- A correct answer keeps each intended implementation. -/
theorem correct_answer_keeps_intent (intended : Impl → Prop) (beh : Impl → In → Out)
    (x : In) (y : Out) (h : CorrectAnswer intended beh x y) (i : Impl) (hi : intended i) :
    Keeps beh x y i :=
  h i hi

/-- A wrong answer removes each intended implementation. -/
theorem wrong_answer_removes_intent (intended : Impl → Prop) (beh : Impl → In → Out)
    (x : In) (y y' : Out) (hc : CorrectAnswer intended beh x y) (hne : y' ≠ y)
    (i : Impl) (hi : intended i) : ¬ Keeps beh x y' i :=
  fun hk => hne (hk.symm.trans (hc i hi))

/-- An input on which the pool agrees gives no information: an answer keeps all of the pool or none of it. -/
theorem agreeing_input_uninformative (pool : Impl → Prop) (beh : Impl → In → Out) (x : In)
    (hag : ∀ i j, pool i → pool j → beh i x = beh j x) (y : Out) :
    (∀ i, pool i → Keeps beh x y i) ∨ (∀ i, pool i → ¬ Keeps beh x y i) := by
  cases Classical.em (∃ k, pool k ∧ beh k x = y) with
  | inl h =>
    obtain ⟨k, hk, hky⟩ := h
    exact Or.inl (fun i hi => (hag i k hi hk).trans hky)
  | inr h => exact Or.inr (fun i hi hk => h ⟨i, hi, hk⟩)

/-- Each answer at an underdetermined input rejects a conforming implementation, so the design becomes more precise. -/
theorem answer_narrows (w : World Impl Obl) (beh : Impl → In → Out) (x : In)
    (h : Underdetermined w beh x) (y : Out) : ∃ i, Conforms w i ∧ ¬ Keeps beh x y i := by
  obtain ⟨a, b, ha, hb, hne⟩ := h
  cases Classical.em (beh a x = y) with
  | inr h1 => exact ⟨a, ha, h1⟩
  | inl h1 => exact ⟨b, hb, fun h2 => hne (h1.trans h2.symm)⟩

end Behaviour

/-! ## 14. Contrast pairs -/

/-- One accepted and one rejected implementation for an obligation. -/
structure Contrast (Impl : Type) where
  accept : Impl
  reject : Impl

/-- The pair agrees with the design: the accepted side satisfies the obligation and the rejected side does not. -/
def TrueContrast (w : World Impl Obl) (o : Obl) (p : Contrast Impl) : Prop :=
  w.sat o p.accept ∧ ¬ w.sat o p.reject

/-- The approver accepted the side that violates the obligation. -/
def InvertedContrast (w : World Impl Obl) (o : Obl) (p : Contrast Impl) : Prop :=
  ¬ w.sat o p.accept ∧ w.sat o p.reject

/-- The bound check passes the accepted side and fails the rejected side. -/
def Separates (c : Capsule Impl Obl) (o : Obl) (p : Contrast Impl) : Prop :=
  verdict c o p.accept = .pass ∧ verdict c o p.reject = .fail

/-- A check that separates a pair is bound, and it gives the two sides different results. -/
theorem separates_witnessed (c : Capsule Impl Obl) (o : Obl) (p : Contrast Impl)
    (h : Separates c o p) :
    ∃ run, c.bind o = .checked run ∧ run p.accept = true ∧ run p.reject = false := by
  obtain ⟨r1, hb1, hr1⟩ := (verdict_pass_iff c o p.accept).mp h.1
  obtain ⟨r2, hb2, hr2⟩ := (verdict_fail_iff c o p.reject).mp h.2
  rw [hb1] at hb2
  cases hb2
  exact ⟨r1, hb1, hr1, hr2⟩

/--
A check that separates a pair reads an observation that differs between the two sides.
No check over an observation that the two sides share can separate them.
-/
theorem separation_needs_observation {Ω : Type} (c : Capsule Impl Obl) (o : Obl)
    (p : Contrast Impl) (hs : Separates c o p) (obs : Impl → Ω) (f : Ω → Bool)
    (hf : ∀ run, c.bind o = .checked run → ∀ i, run i = f (obs i)) :
    obs p.accept ≠ obs p.reject := by
  obtain ⟨run, hb, ha, hr⟩ := separates_witnessed c o p hs
  intro heq
  have h1 := hf run hb p.accept
  have h2 := hf run hb p.reject
  rw [heq] at h1
  have h3 : run p.accept = run p.reject := h1.trans h2.symm
  rw [h3, hr] at ha
  cases ha

/-- On a true pair that the check separates, the hold of the rejected side names a real violation. -/
theorem true_contrast_hold (w : World Impl Obl) (c : Capsule Impl Obl) (o : Obl)
    (p : Contrast Impl) (ho : c.has o) (ht : TrueContrast w o p) (hs : Separates c o p) :
    Holds c o p.reject ∧ ¬ w.sat o p.reject ∧ ¬ FalseAlarm w c o p.accept := by
  refine ⟨⟨ho, hs.2⟩, ht.2, fun h => ?_⟩
  have hv := h.2.1
  rw [hs.1] at hv
  cases hv

/--
An inverted pair makes the check wrong in the two directions. The violating side survives,
and the satisfying side gets a false alarm.
-/
theorem inverted_contrast_errs (w : World Impl Obl) (c : Capsule Impl Obl) (o : Obl)
    (p : Contrast Impl) (ho : c.has o) (hi : InvertedContrast w o p) (hs : Separates c o p) :
    Survives w c o p.accept ∧ FalseAlarm w c o p.reject :=
  ⟨⟨ho, hs.1, hi.1⟩, ⟨ho, hs.2, hi.2⟩⟩

/-- A check that separates an inverted pair is not sound. -/
theorem inverted_contrast_unsound (w : World Impl Obl) (c : Capsule Impl Obl) (o : Obl)
    (p : Contrast Impl) (ho : c.has o) (hi : InvertedContrast w o p) (hs : Separates c o p) :
    ¬ SoundBinding w c o :=
  falseAlarm_unsound w c o p.reject (inverted_contrast_errs w c o p ho hi hs).2

/-! ## 15. Counterfeits and refinement -/

/-- A check that fails each member of a list of counterfeits is adequate on that list. -/
theorem adequate_on_killed (w : World Impl Obl) (c : Capsule Impl Obl) (o : Obl)
    (l : List Impl) (hk : ∀ i, i ∈ l → verdict c o i = .fail) :
    AdequateOn (fun i => i ∈ l) w c o := by
  intro run hb i hi hr
  obtain ⟨run', hb', hr'⟩ := (verdict_fail_iff c o i).mp (hk i hi)
  rw [hb] at hb'
  cases hb'
  rw [hr] at hr'
  cases hr'

/-- One surviving counterfeit inside a fault class shows that the check is not adequate on that class. -/
theorem survivor_refutes_adequacy (F : Impl → Prop) (w : World Impl Obl) (c : Capsule Impl Obl)
    (o : Obl) (i : Impl) (hF : F i) (h : Survives w c o i) : ¬ AdequateOn F w c o := by
  intro ha
  obtain ⟨run, hb, hr⟩ := (verdict_pass_iff c o i).mp h.2.1
  exact h.2.2 (ha run hb i hF hr)

/-- A hold blocks the clearance. -/
theorem hold_blocks_clear (c : Capsule Impl Obl) (o : Obl) (i : Impl) (h : Holds c o i) :
    ¬ Clears c i := by
  intro hc
  have hv := hc o h.1
  rw [h.2] at hv
  cases hv

/-- One refinement step blocks the counterexample, and it clears nothing that the old capsule held. -/
theorem refinement_step {c c' : Capsule Impl Obl} (he : Extends c c') (o : Obl) (i : Impl)
    (h : Holds c' o i) : ¬ Clears c' i ∧ ∀ j, Clears c' j → Clears c j :=
  ⟨hold_blocks_clear c' o i h, fun j => clears_antitone he j⟩

theorem countP_le_of_imp {α : Type} (p q : α → Bool) (h : ∀ x, p x = true → q x = true)
    (l : List α) : l.countP p ≤ l.countP q := by
  induction l with
  | nil => simp
  | cons x xs ih =>
    have hx := h x
    simp only [List.countP_cons]
    cases hp : p x <;> cases hq : q x <;> simp_all <;> omega

theorem countP_lt_of_witness {α : Type} (p q : α → Bool)
    (hpq : ∀ x, p x = true → q x = true) (a : α) (hq : q a = true) (hp : p a = false) :
    ∀ l : List α, a ∈ l → l.countP p < l.countP q := by
  intro l
  induction l with
  | nil => intro h; cases h
  | cons x xs ih =>
    intro hmem
    have hle := countP_le_of_imp p q hpq xs
    simp only [List.countP_cons]
    cases List.mem_cons.mp hmem with
    | inl heq =>
      subst heq
      rw [hq, hp]
      simp
      omega
    | inr hxs =>
      have hlt := ih hxs
      have hx := hpq x
      cases hpx : p x <;> cases hqx : q x <;> simp_all <;> omega

section Refinement

open Classical

/--
On a finite list of implementations, a refinement step that holds one cleared member
lowers the count of cleared members. The loop ends after at most that count of steps.
-/
theorem refinement_progress {c c' : Capsule Impl Obl} (he : Extends c c') (l : List Impl)
    (o : Obl) (i : Impl) (hi : i ∈ l) (hc : Clears c i) (hh : Holds c' o i) :
    l.countP (fun j => decide (Clears c' j)) < l.countP (fun j => decide (Clears c j)) :=
  countP_lt_of_witness (fun j => decide (Clears c' j)) (fun j => decide (Clears c j))
    (fun x hx => decide_eq_true (clears_antitone he x (of_decide_eq_true hx)))
    i (decide_eq_true hc) (decide_eq_false (hold_blocks_clear c' o i hh)) l hi

end Refinement

end Settlement
