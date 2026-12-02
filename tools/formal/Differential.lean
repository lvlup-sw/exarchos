import Settlement

/-!
# Differential settlement: the ledger and the row rule

Probes give each tree a fact table. A ledger holds, for each fact, the values that the
operator accepted and the values that the operator rejected. A row passes on an accepted
value, fails on a rejected value, and is unresolved in each other case.

The file proves the four guarantees that follow from this construction. The two
statistical guarantees of the proposal are not here, because they rest on a measurement.
The model is not the product. Nothing compares it with `src/`.
-/

namespace Differential

/-- What the probes observed on one tree. `none` means that no probe gave the fact. -/
abbrev Table (Fact Val : Type) := Fact → Option Val

/-- The frozen ledger. For each fact it holds the accepted values and the rejected values. -/
structure Ledger (Fact Val : Type) where
  acc : Fact → Val → Bool
  rej : Fact → Val → Bool

inductive Outcome where
  | passed
  | failed
  | unresolved
  deriving DecidableEq, Repr

variable {Fact Val Cand : Type}

/-- No value is on the two sides of one fact. Prepare refuses a ledger without this property. -/
def Ledger.Disjoint (L : Ledger Fact Val) : Prop :=
  ∀ f v, L.acc f v = true → L.rej f v = false

/-- The row of one fact for one tree. -/
def row (L : Ledger Fact Val) (t : Table Fact Val) (f : Fact) : Outcome :=
  match t f with
  | none => .unresolved
  | some v => if L.acc f v then .passed else if L.rej f v then .failed else .unresolved

theorem row_passed_iff (L : Ledger Fact Val) (t : Table Fact Val) (f : Fact) :
    row L t f = .passed ↔ ∃ v, t f = some v ∧ L.acc f v = true := by
  unfold row
  cases h : t f with
  | none => simp
  | some v => cases ha : L.acc f v <;> cases hr : L.rej f v <;> simp [ha, hr]

theorem row_failed_iff (L : Ledger Fact Val) (t : Table Fact Val) (f : Fact) :
    row L t f = .failed ↔ ∃ v, t f = some v ∧ L.acc f v = false ∧ L.rej f v = true := by
  unfold row
  cases h : t f with
  | none => simp
  | some v => cases ha : L.acc f v <;> cases hr : L.rej f v <;> simp [ha, hr]

/-- A fact that no probe gave is unresolved. It is never passed and never failed. -/
theorem absent_fact_unresolved (L : Ledger Fact Val) (t : Table Fact Val) (f : Fact)
    (h : t f = none) : row L t f = .unresolved := by
  simp [row, h]

/-- A value with no label is unresolved. -/
theorem unlabelled_value_unresolved (L : Ledger Fact Val) (t : Table Fact Val) (f : Fact)
    (v : Val) (h : t f = some v) (ha : L.acc f v = false) (hr : L.rej f v = false) :
    row L t f = .unresolved := by
  simp [row, h, ha, hr]

/-- A fact with no rejected value cannot fail. Its clause is advisory. -/
theorem empty_rej_never_fails (L : Ledger Fact Val) (t : Table Fact Val) (f : Fact)
    (h : ∀ v, L.rej f v = false) : row L t f ≠ .failed := by
  intro hf
  obtain ⟨v, _, _, hr⟩ := (row_failed_iff L t f).mp hf
  rw [h v] at hr
  cases hr

/-! ## Faithful ledgers: a hold is a real violation -/

/--
Each label of the ledger agrees with the judgement of the operator. The judgement reads
the fact and its value only. That is the probe-adequacy assumption of the proposal.
-/
def FaithfulTo (judge : Fact → Val → Bool) (L : Ledger Fact Val) : Prop :=
  (∀ f v, L.acc f v = true → judge f v = true) ∧ (∀ f v, L.rej f v = true → judge f v = false)

theorem faithful_disjoint {judge : Fact → Val → Bool} {L : Ledger Fact Val}
    (h : FaithfulTo judge L) : L.Disjoint := by
  intro f v ha
  cases hr : L.rej f v with
  | false => rfl
  | true =>
    have h1 := h.1 f v ha
    have h2 := h.2 f v hr
    rw [h1] at h2
    cases h2

/-- A failed row of a faithful ledger names a value that the operator rejects. -/
theorem failed_is_violation {judge : Fact → Val → Bool} {L : Ledger Fact Val}
    (hF : FaithfulTo judge L) (t : Table Fact Val) (f : Fact) (h : row L t f = .failed) :
    ∃ v, t f = some v ∧ judge f v = false := by
  obtain ⟨v, hv, _, hr⟩ := (row_failed_iff L t f).mp h
  exact ⟨v, hv, hF.2 f v hr⟩

/-- A passed row of a faithful ledger names a value that the operator accepts. -/
theorem passed_is_accepted {judge : Fact → Val → Bool} {L : Ledger Fact Val}
    (hF : FaithfulTo judge L) (t : Table Fact Val) (f : Fact) (h : row L t f = .passed) :
    ∃ v, t f = some v ∧ judge f v = true := by
  obtain ⟨v, hv, ha⟩ := (row_passed_iff L t f).mp h
  exact ⟨v, hv, hF.1 f v ha⟩

/-! ## The ledger that prepare compiles from a pool -/

section Compile

variable [DecidableEq Val]

/-- A candidate of the pool gave the value for the fact. -/
def observed (pool : List Cand) (tab : Cand → Table Fact Val) (f : Fact) (v : Val) : Bool :=
  pool.any (fun c => decide (tab c f = some v))

theorem observed_iff (pool : List Cand) (tab : Cand → Table Fact Val) (f : Fact) (v : Val) :
    observed pool tab f v = true ↔ ∃ c, c ∈ pool ∧ tab c f = some v := by
  simp [observed]

/--
The ledger of one round. It labels a value only when the operator was asked about the
fact and a candidate of the pool gave the value.
-/
def compile (pool : List Cand) (tab : Cand → Table Fact Val) (asked : Fact → Bool)
    (judge : Fact → Val → Bool) : Ledger Fact Val where
  acc f v := asked f && observed pool tab f v && judge f v
  rej f v := asked f && observed pool tab f v && !judge f v

theorem compile_acc_iff (pool : List Cand) (tab : Cand → Table Fact Val) (asked : Fact → Bool)
    (judge : Fact → Val → Bool) (f : Fact) (v : Val) :
    (compile pool tab asked judge).acc f v = true ↔
      asked f = true ∧ observed pool tab f v = true ∧ judge f v = true := by
  simp [compile, and_assoc]

theorem compile_rej_iff (pool : List Cand) (tab : Cand → Table Fact Val) (asked : Fact → Bool)
    (judge : Fact → Val → Bool) (f : Fact) (v : Val) :
    (compile pool tab asked judge).rej f v = true ↔
      asked f = true ∧ observed pool tab f v = true ∧ judge f v = false := by
  simp [compile, and_assoc]

theorem compile_faithful (pool : List Cand) (tab : Cand → Table Fact Val) (asked : Fact → Bool)
    (judge : Fact → Val → Bool) : FaithfulTo judge (compile pool tab asked judge) :=
  ⟨fun f v h => ((compile_acc_iff pool tab asked judge f v).mp h).2.2,
   fun f v h => ((compile_rej_iff pool tab asked judge f v).mp h).2.2⟩

theorem compile_disjoint (pool : List Cand) (tab : Cand → Table Fact Val) (asked : Fact → Bool)
    (judge : Fact → Val → Bool) : (compile pool tab asked judge).Disjoint :=
  faithful_disjoint (compile_faithful pool tab asked judge)

/--
No novel hold. A failed row cites a candidate of the pool that gave the same value, and
the operator rejected that value.
-/
theorem failed_cites_rejected (pool : List Cand) (tab : Cand → Table Fact Val)
    (asked : Fact → Bool) (judge : Fact → Val → Bool) (t : Table Fact Val) (f : Fact)
    (h : row (compile pool tab asked judge) t f = .failed) :
    ∃ v c, t f = some v ∧ c ∈ pool ∧ tab c f = some v ∧ judge f v = false := by
  obtain ⟨v, hv, _, hr⟩ := (row_failed_iff _ t f).mp h
  obtain ⟨_, hobs, hj⟩ := (compile_rej_iff pool tab asked judge f v).mp hr
  obtain ⟨c, hc, hcv⟩ := (observed_iff pool tab f v).mp hobs
  exact ⟨v, c, hv, hc, hcv, hj⟩

/-- A passed row cites a candidate of the pool that gave the same value, and the operator accepted it. -/
theorem passed_cites_accepted (pool : List Cand) (tab : Cand → Table Fact Val)
    (asked : Fact → Bool) (judge : Fact → Val → Bool) (t : Table Fact Val) (f : Fact)
    (h : row (compile pool tab asked judge) t f = .passed) :
    ∃ v c, t f = some v ∧ c ∈ pool ∧ tab c f = some v ∧ judge f v = true := by
  obtain ⟨v, hv, ha⟩ := (row_passed_iff _ t f).mp h
  obtain ⟨_, hobs, hj⟩ := (compile_acc_iff pool tab asked judge f v).mp ha
  obtain ⟨c, hc, hcv⟩ := (observed_iff pool tab f v).mp hobs
  exact ⟨v, c, hv, hc, hcv, hj⟩

/-- A value that no candidate gave is unresolved. It is a new question and not a hold. -/
theorem novel_value_unresolved (pool : List Cand) (tab : Cand → Table Fact Val)
    (asked : Fact → Bool) (judge : Fact → Val → Bool) (t : Table Fact Val) (f : Fact) (v : Val)
    (hv : t f = some v) (hnew : ∀ c, c ∈ pool → tab c f ≠ some v) :
    row (compile pool tab asked judge) t f = .unresolved := by
  have hobs : observed pool tab f v = false := by
    cases ho : observed pool tab f v with
    | false => rfl
    | true =>
      obtain ⟨c, hc, hcv⟩ := (observed_iff pool tab f v).mp ho
      exact absurd hcv (hnew c hc)
  apply unlabelled_value_unresolved _ t f v hv
  · simp [compile, hobs]
  · simp [compile, hobs]

/--
No vacuous clause. An accepted candidate and a rejected candidate on an asked fact give a
row that passes on the first and fails on the second.
-/
theorem clause_separates (pool : List Cand) (tab : Cand → Table Fact Val) (asked : Fact → Bool)
    (judge : Fact → Val → Bool) (f : Fact) (a r : Cand) (va vr : Val)
    (hask : asked f = true) (ha : a ∈ pool) (hr : r ∈ pool)
    (hta : tab a f = some va) (htr : tab r f = some vr)
    (hja : judge f va = true) (hjr : judge f vr = false) :
    row (compile pool tab asked judge) (tab a) f = .passed ∧
      row (compile pool tab asked judge) (tab r) f = .failed := by
  have hoa : observed pool tab f va = true := (observed_iff pool tab f va).mpr ⟨a, ha, hta⟩
  have hor : observed pool tab f vr = true := (observed_iff pool tab f vr).mpr ⟨r, hr, htr⟩
  constructor
  · exact (row_passed_iff _ _ f).mpr ⟨va, hta, (compile_acc_iff pool tab asked judge f va).mpr ⟨hask, hoa, hja⟩⟩
  · refine (row_failed_iff _ _ f).mpr ⟨vr, htr, ?_, (compile_rej_iff pool tab asked judge f vr).mpr ⟨hask, hor, hjr⟩⟩
    simp [compile, hjr]

/-- A fact with a rejected value has a candidate of the pool whose row fails. -/
theorem blocking_has_rejected_witness (pool : List Cand) (tab : Cand → Table Fact Val)
    (asked : Fact → Bool) (judge : Fact → Val → Bool) (f : Fact) (v : Val)
    (h : (compile pool tab asked judge).rej f v = true) :
    ∃ c, c ∈ pool ∧ row (compile pool tab asked judge) (tab c) f = .failed := by
  obtain ⟨_, hobs, _⟩ := (compile_rej_iff pool tab asked judge f v).mp h
  obtain ⟨c, hc, hcv⟩ := (observed_iff pool tab f v).mp hobs
  exact ⟨c, hc, (row_failed_iff _ _ f).mpr
    ⟨v, hcv, compile_disjoint_acc pool tab asked judge f v h, h⟩⟩
where
  compile_disjoint_acc (pool : List Cand) (tab : Cand → Table Fact Val) (asked : Fact → Bool)
      (judge : Fact → Val → Bool) (f : Fact) (v : Val)
      (h : (compile pool tab asked judge).rej f v = true) :
      (compile pool tab asked judge).acc f v = false := by
    cases ha : (compile pool tab asked judge).acc f v with
    | false => rfl
    | true =>
      have := compile_disjoint pool tab asked judge f v ha
      rw [h] at this
      cases this

/-- An accepted value has a candidate of the pool whose row passes. -/
theorem accepted_has_witness (pool : List Cand) (tab : Cand → Table Fact Val)
    (asked : Fact → Bool) (judge : Fact → Val → Bool) (f : Fact) (v : Val)
    (h : (compile pool tab asked judge).acc f v = true) :
    ∃ c, c ∈ pool ∧ row (compile pool tab asked judge) (tab c) f = .passed := by
  obtain ⟨_, hobs, _⟩ := (compile_acc_iff pool tab asked judge f v).mp h
  obtain ⟨c, hc, hcv⟩ := (observed_iff pool tab f v).mp hobs
  exact ⟨c, hc, (row_passed_iff _ _ f).mpr ⟨v, hcv, h⟩⟩

/-- A candidate of the pool has no unresolved row on an asked fact that a probe gave. -/
theorem pool_member_resolved (pool : List Cand) (tab : Cand → Table Fact Val)
    (asked : Fact → Bool) (judge : Fact → Val → Bool) (f : Fact) (c : Cand) (v : Val)
    (hask : asked f = true) (hc : c ∈ pool) (hv : tab c f = some v) :
    row (compile pool tab asked judge) (tab c) f ≠ .unresolved := by
  have hobs : observed pool tab f v = true := (observed_iff pool tab f v).mpr ⟨c, hc, hv⟩
  cases hj : judge f v with
  | true =>
    have hp : row (compile pool tab asked judge) (tab c) f = .passed :=
      (row_passed_iff _ _ f).mpr ⟨v, hv, (compile_acc_iff pool tab asked judge f v).mpr ⟨hask, hobs, hj⟩⟩
    rw [hp]
    intro h
    cases h
  | false =>
    have hf : row (compile pool tab asked judge) (tab c) f = .failed := by
      refine (row_failed_iff _ _ f).mpr ⟨v, hv, ?_, (compile_rej_iff pool tab asked judge f v).mpr ⟨hask, hobs, hj⟩⟩
      simp [compile, hj]
    rw [hf]
    intro h
    cases h

end Compile

/-! ## The requirement: the Kleene conjunction of its rows -/

/-- Strong Kleene conjunction. One failed row decides. If no row failed, one unresolved row decides. -/
def all3 : List Outcome → Outcome
  | [] => .passed
  | o :: os =>
    match o, all3 os with
    | .failed, _ => .failed
    | _, .failed => .failed
    | .unresolved, _ => .unresolved
    | _, .unresolved => .unresolved
    | .passed, .passed => .passed

theorem all3_passed_iff (os : List Outcome) : all3 os = .passed ↔ ∀ o, o ∈ os → o = .passed := by
  induction os with
  | nil => simp [all3]
  | cons o os ih =>
    cases o <;> cases h : all3 os <;> simp_all [all3] <;> assumption

theorem all3_failed_iff (os : List Outcome) : all3 os = .failed ↔ Outcome.failed ∈ os := by
  induction os with
  | nil => simp [all3]
  | cons o os ih =>
    cases o <;> cases h : all3 os <;> simp_all [all3]

/-- The outcome of a requirement over the facts that it binds. -/
def requirement (L : Ledger Fact Val) (fs : List Fact) (t : Table Fact Val) : Outcome :=
  all3 (fs.map (row L t))

theorem requirement_passed_iff (L : Ledger Fact Val) (fs : List Fact) (t : Table Fact Val) :
    requirement L fs t = .passed ↔ ∀ f, f ∈ fs → row L t f = .passed := by
  simp [requirement, all3_passed_iff]

theorem requirement_failed_iff (L : Ledger Fact Val) (fs : List Fact) (t : Table Fact Val) :
    requirement L fs t = .failed ↔ ∃ f, f ∈ fs ∧ row L t f = .failed := by
  simp [requirement, all3_failed_iff]

/--
Sound settle. A requirement that passed has an accepted value on each of its facts. With a
faithful ledger, the operator accepts each of those values.
-/
theorem settle_sound {judge : Fact → Val → Bool} {L : Ledger Fact Val} (hF : FaithfulTo judge L)
    (fs : List Fact) (t : Table Fact Val) (h : requirement L fs t = .passed) :
    ∀ f, f ∈ fs → ∃ v, t f = some v ∧ L.acc f v = true ∧ judge f v = true := by
  intro f hf
  obtain ⟨v, hv, ha⟩ := (row_passed_iff L t f).mp ((requirement_passed_iff L fs t).mp h f hf)
  exact ⟨v, hv, ha, hF.1 f v ha⟩

/-- Settle reads only the facts of the requirement. It claims nothing about another fact. -/
theorem requirement_reads_only_its_facts (L : Ledger Fact Val) (fs : List Fact)
    (t t' : Table Fact Val) (h : ∀ f, f ∈ fs → t f = t' f) :
    requirement L fs t = requirement L fs t' := by
  have hrow : ∀ f, f ∈ fs → row L t f = row L t' f := by
    intro f hf
    simp [row, h f hf]
  unfold requirement
  rw [List.map_congr_left hrow]

section Select

variable [DecidableEq Val]

/--
A candidate of the pool whose value the operator accepts on each asked fact passes the
requirement. Selection needs no further question.
-/
theorem selected_candidate_passes (pool : List Cand) (tab : Cand → Table Fact Val)
    (asked : Fact → Bool) (judge : Fact → Val → Bool) (fs : List Fact) (c : Cand)
    (hc : c ∈ pool)
    (h : ∀ f, f ∈ fs → asked f = true ∧ ∃ v, tab c f = some v ∧ judge f v = true) :
    requirement (compile pool tab asked judge) fs (tab c) = .passed := by
  apply (requirement_passed_iff _ fs (tab c)).mpr
  intro f hf
  obtain ⟨hask, v, hv, hj⟩ := h f hf
  have hobs : observed pool tab f v = true := (observed_iff pool tab f v).mpr ⟨c, hc, hv⟩
  exact (row_passed_iff _ _ f).mpr ⟨v, hv, (compile_acc_iff pool tab asked judge f v).mpr ⟨hask, hobs, hj⟩⟩

end Select

/-! ## Refinement: a ledger only grows -/

/-- The second ledger keeps each label of the first. -/
def Extends (L L' : Ledger Fact Val) : Prop :=
  (∀ f v, L.acc f v = true → L'.acc f v = true) ∧ (∀ f v, L.rej f v = true → L'.rej f v = true)

theorem extends_refl (L : Ledger Fact Val) : Extends L L :=
  ⟨fun _ _ h => h, fun _ _ h => h⟩

theorem extends_trans {L₁ L₂ L₃ : Ledger Fact Val} (h₁ : Extends L₁ L₂) (h₂ : Extends L₂ L₃) :
    Extends L₁ L₃ :=
  ⟨fun f v h => h₂.1 f v (h₁.1 f v h), fun f v h => h₂.2 f v (h₁.2 f v h)⟩

/-- A passed row stays passed in each extension. -/
theorem extends_keeps_passed {L L' : Ledger Fact Val} (he : Extends L L') (t : Table Fact Val)
    (f : Fact) (h : row L t f = .passed) : row L' t f = .passed := by
  obtain ⟨v, hv, ha⟩ := (row_passed_iff L t f).mp h
  exact (row_passed_iff L' t f).mpr ⟨v, hv, he.1 f v ha⟩

/-- A failed row stays failed in each disjoint extension. -/
theorem extends_keeps_failed {L L' : Ledger Fact Val} (he : Extends L L') (hd : L'.Disjoint)
    (t : Table Fact Val) (f : Fact) (h : row L t f = .failed) : row L' t f = .failed := by
  obtain ⟨v, hv, _, hr⟩ := (row_failed_iff L t f).mp h
  have hr' := he.2 f v hr
  have ha' : L'.acc f v = false := by
    cases ha : L'.acc f v with
    | false => rfl
    | true =>
      have := hd f v ha
      rw [hr'] at this
      cases this
  exact (row_failed_iff L' t f).mpr ⟨v, hv, ha', hr'⟩

/--
The order is exact. If each decided row of a disjoint ledger keeps its outcome in a second
ledger, the second ledger extends the first. So a revision that is not an extension changes
a decided row.
-/
theorem extends_of_keeps {L L' : Ledger Fact Val} (hd : L.Disjoint)
    (hp : ∀ (t : Table Fact Val) f, row L t f = .passed → row L' t f = .passed)
    (hf : ∀ (t : Table Fact Val) f, row L t f = .failed → row L' t f = .failed) :
    Extends L L' := by
  constructor
  · intro f v ha
    have h := hp (fun _ => some v) f ((row_passed_iff L _ f).mpr ⟨v, rfl, ha⟩)
    obtain ⟨w, hw, haw⟩ := (row_passed_iff L' _ f).mp h
    cases hw
    exact haw
  · intro f v hr
    have ha : L.acc f v = false := by
      cases ha : L.acc f v with
      | false => rfl
      | true =>
        have := hd f v ha
        rw [hr] at this
        cases this
    have h := hf (fun _ => some v) f ((row_failed_iff L _ f).mpr ⟨v, rfl, ha, hr⟩)
    obtain ⟨w, hw, _, hrw⟩ := (row_failed_iff L' _ f).mp h
    cases hw
    exact hrw

section Label

variable [DecidableEq Fact] [DecidableEq Val]

/-- One answer of the operator on one value of one fact. -/
def label (L : Ledger Fact Val) (f₀ : Fact) (v₀ : Val) (ok : Bool) : Ledger Fact Val where
  acc f v := L.acc f v || (decide (f = f₀ ∧ v = v₀) && ok)
  rej f v := L.rej f v || (decide (f = f₀ ∧ v = v₀) && !ok)

theorem label_extends (L : Ledger Fact Val) (f₀ : Fact) (v₀ : Val) (ok : Bool) :
    Extends L (label L f₀ v₀ ok) := by
  constructor <;> intro f v h <;> simp [label, h]

/-- A label on a value with no label keeps the two sides disjoint. -/
theorem label_disjoint (L : Ledger Fact Val) (f₀ : Fact) (v₀ : Val) (ok : Bool)
    (hd : L.Disjoint) (ha : L.acc f₀ v₀ = false) (hr : L.rej f₀ v₀ = false) :
    (label L f₀ v₀ ok).Disjoint := by
  intro f v h
  by_cases heq : f = f₀ ∧ v = v₀
  · obtain ⟨hf, hv⟩ := heq
    subst hf
    subst hv
    cases ok <;> simp_all [label]
  · have hacc : L.acc f v = true := by simpa [label, heq] using h
    simp [label, heq, hd f v hacc]

/-- A label that agrees with the operator keeps the ledger faithful. -/
theorem label_faithful {judge : Fact → Val → Bool} (L : Ledger Fact Val) (f₀ : Fact) (v₀ : Val)
    (hF : FaithfulTo judge L) : FaithfulTo judge (label L f₀ v₀ (judge f₀ v₀)) := by
  constructor
  · intro f v h
    by_cases heq : f = f₀ ∧ v = v₀
    · obtain ⟨hf, hv⟩ := heq
      subst hf
      subst hv
      cases hj : judge f v with
      | true => rfl
      | false =>
        have hacc : L.acc f v = true := by simpa [label, hj] using h
        have := hF.1 f v hacc
        rw [hj] at this
        cases this
    · have hacc : L.acc f v = true := by simpa [label, heq] using h
      exact hF.1 f v hacc
  · intro f v h
    by_cases heq : f = f₀ ∧ v = v₀
    · obtain ⟨hf, hv⟩ := heq
      subst hf
      subst hv
      cases hj : judge f v with
      | false => rfl
      | true =>
        have hrej : L.rej f v = true := by simpa [label, hj] using h
        have := hF.2 f v hrej
        rw [hj] at this
        cases this
    · have hrej : L.rej f v = true := by simpa [label, heq] using h
      exact hF.2 f v hrej

/-- After the answer, the row of a tree with that value is not unresolved. -/
theorem label_resolves (L : Ledger Fact Val) (f₀ : Fact) (v₀ : Val) (ok : Bool)
    (t : Table Fact Val) (hv : t f₀ = some v₀) : row (label L f₀ v₀ ok) t f₀ ≠ .unresolved := by
  intro h
  unfold row at h
  rw [hv] at h
  cases ok <;> cases ha : L.acc f₀ v₀ <;> cases hr : L.rej f₀ v₀ <;> simp [label, ha, hr] at h

end Label

/-! ## Progress: each answer lowers the count of unresolved rows -/

section Progress

/-- A row that an extension leaves unresolved was unresolved before. -/
theorem unresolved_of_extends {L L' : Ledger Fact Val} (he : Extends L L') (hd : L'.Disjoint)
    (t : Table Fact Val) (f : Fact) (h : row L' t f = .unresolved) : row L t f = .unresolved := by
  cases hrow : row L t f with
  | unresolved => rfl
  | passed =>
    rw [extends_keeps_passed he t f hrow] at h
    cases h
  | failed =>
    rw [extends_keeps_failed he hd t f hrow] at h
    cases h

/--
On a finite list of rows, an extension that resolves one unresolved row lowers the count of
unresolved rows. The loop of questions ends after at most that count of answers.
-/
theorem refinement_progress {L L' : Ledger Fact Val} (he : Extends L L') (hd : L'.Disjoint)
    (l : List (Table Fact Val × Fact)) (x : Table Fact Val × Fact) (hx : x ∈ l)
    (hbefore : row L x.1 x.2 = .unresolved) (hafter : row L' x.1 x.2 ≠ .unresolved) :
    l.countP (fun y => decide (row L' y.1 y.2 = .unresolved)) <
      l.countP (fun y => decide (row L y.1 y.2 = .unresolved)) :=
  Settlement.countP_lt_of_witness
    (fun y => decide (row L' y.1 y.2 = .unresolved))
    (fun y => decide (row L y.1 y.2 = .unresolved))
    (fun y hy => decide_eq_true (unresolved_of_extends he hd y.1 y.2 (of_decide_eq_true hy)))
    x (decide_eq_true hbefore) (decide_eq_false hafter) l hx

end Progress

/-! ## The refusal rule for answers that conflict -/

section Labels

variable [DecidableEq Fact] [DecidableEq Val]

/-- The ledger of a list of answers. Each answer is a fact, a value and a decision. -/
def fromLabels (ls : List (Fact × Val × Bool)) : Ledger Fact Val where
  acc f v := decide ((f, v, true) ∈ ls)
  rej f v := decide ((f, v, false) ∈ ls)

/--
A list of answers gives a disjoint ledger exactly when no value has the two decisions.
Prepare refuses each other list, so one value is never accepted and rejected.
-/
theorem fromLabels_disjoint_iff (ls : List (Fact × Val × Bool)) :
    (fromLabels ls).Disjoint ↔ ∀ f v, (f, v, true) ∈ ls → (f, v, false) ∉ ls := by
  simp [Ledger.Disjoint, fromLabels]

end Labels

end Differential
