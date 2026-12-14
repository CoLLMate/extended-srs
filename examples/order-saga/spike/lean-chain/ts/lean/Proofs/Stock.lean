import LeanTsModel.stock

/-! The TypeScript functions of `src/stock.ts` refine the executable Lean function `StockExec`. -/

namespace LeanTsModel.stock

theorem reserve.proof.refines : reserve.obligation.refines := by
  intro onHand reserved q
  simp only [reserve, LeanTsEmbed.stock.spec.reserveSpec, StockExec.reserveQty]
  have hm : StockExec.maxQty = 3 := rfl
  split <;> (try split) <;> (try split) <;> simp_all [Id.run] <;> first | rfl | omega

theorem release.proof.refines : release.obligation.refines := by
  intro reserved q
  simp only [release, LeanTsEmbed.stock.spec.releaseSpec, StockExec.releaseQty]
  have hm : StockExec.maxQty = 3 := rfl
  split <;> split <;> simp_all [Id.run] <;> first | rfl | omega

end LeanTsModel.stock
