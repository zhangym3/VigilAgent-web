import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Save, Search, Trash2, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { PolicyEntry } from "../rule-studio/ruleTypes";

interface PreDischargeDictTabProps {
  onNotify: (msg: string, isErr?: boolean) => void;
  onSaved?: () => void;
}

interface AliasRow {
  orgCode: string;
  tenantOrgId: string;
}

interface ConsentRule {
  std_item_id: string;
  item_name: string;
  item_codes: string[];
  insur_codes: string[];
  required_titles: string[];
  category: "transfusion" | "exam" | "other";
  count_by_distinct_dates: boolean;
  require_all_titles: boolean;
}

interface DrugEntry {
  code: string;
  drug_name: string;
  suffix: string;
  keywords: string[];
  item_codes: string[];
  insur_codes: string[];
  limit_days: string;
}

const COMMON_FN_CODES: ReadonlyArray<{ code: string; label: string }> = [
  { code: "0", label: "公共数据" },
  { code: "1000", label: "入院登记" },
  { code: "1002", label: "信息变更" },
  { code: "1004", label: "预约住院" },
  { code: "1010", label: "预出院审核" },
  { code: "1011", label: "预出院医嘱" },
  { code: "1012", label: "出院结算" },
  { code: "1013", label: "预出规则校验" },
  { code: "1800", label: "转科登记" },
  { code: "1900", label: "入科登记" },
  { code: "1910", label: "转入科室" },
  { code: "2000", label: "事中开始" },
  { code: "2002", label: "事中完成" },
  { code: "2010", label: "自查自纠" },
  { code: "2012", label: "自查预出院" },
  { code: "4001", label: "高危筛查" }
];

const FEE_KINDS: ReadonlyArray<{ key: "CWF" | "HLF" | "ZCF" | "YLFW"; label: string; desc: string }> = [
  { key: "CWF", label: "床位费", desc: "如字典类别 100" },
  { key: "HLF", label: "护理费", desc: "仅分级/重症/新生儿护理，不含专项护理" },
  { key: "ZCF", label: "住院诊查费", desc: "如字典类别 120" },
  { key: "YLFW", label: "医疗废物处置费", desc: "如字典类别 101" }
];

const splitTokens = (raw: string): string[] =>
  Array.from(
    new Set(
      raw
        .split(/[\s,，;；\n\r]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );

export const PreDischargeDictTab: React.FC<PreDischargeDictTabProps> = ({ onNotify, onSaved }) => {
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");

  // 1. org_code_tenant_map
  const [aliasRows, setAliasRows] = useState<AliasRow[]>([]);
  const [newOrgCode, setNewOrgCode] = useState("");
  const [newTenantId, setNewTenantId] = useState("DEFAULT");

  // 2. interface_only_fn_codes
  const [ifaceFnCodes, setIfaceFnCodes] = useState<string[]>([]);
  const [customFnCode, setCustomFnCode] = useState("");

  // 3. fixed_stay_fee_config
  const [rawFixedCfg, setRawFixedCfg] = useState<Record<string, unknown>>({});
  const [strictCodeMatch, setStrictCodeMatch] = useState(true);
  const [feeItemCodes, setFeeItemCodes] = useState<Record<string, string[]>>({ CWF: [], HLF: [], ZCF: [], YLFW: [] });
  const [feeCatCodes, setFeeCatCodes] = useState<Record<string, string[]>>({ CWF: [], HLF: [], ZCF: [], YLFW: [] });
  const [activeFeeKind, setActiveFeeKind] = useState<"CWF" | "HLF" | "ZCF" | "YLFW">("HLF");
  const [feeCodeFilter, setFeeCodeFilter] = useState("");
  const [bulkFeeCodes, setBulkFeeCodes] = useState("");
  const [newCatCode, setNewCatCode] = useState("");

  // 4. consent_notice_config
  const [consentRules, setConsentRules] = useState<ConsentRule[]>([]);
  const [newRuleName, setNewRuleName] = useState("");
  const [newRuleCategory, setNewRuleCategory] = useState<"transfusion" | "exam" | "other">("transfusion");
  const [newRuleItemCodes, setNewRuleItemCodes] = useState("");
  const [newRuleInsurCodes, setNewRuleInsurCodes] = useState("");
  const [newRuleTitles, setNewRuleTitles] = useState("");
  const [newRuleCountDates, setNewRuleCountDates] = useState(true);
  const [newRuleAllTitles, setNewRuleAllTitles] = useState(false);

  // 5. key_monitor_drug_config
  const [kmdCheckOverLimit, setKmdCheckOverLimit] = useState(true);
  const [kmdCheckEarlySelfPay, setKmdCheckEarlySelfPay] = useState(false);
  const [drugs, setDrugs] = useState<DrugEntry[]>([]);
  const [drugFilter, setDrugFilter] = useState("");
  const [editingDrug, setEditingDrug] = useState<DrugEntry | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const policies = await apiFetch<PolicyEntry[]>("/api/v1/rules/policies");
      const byKey = new Map<string, Record<string, unknown>>();
      for (const p of policies) {
        if (p.scope_code === "ALL") {
          byKey.set(p.policy_key, (p.policy_value || {}) as Record<string, unknown>);
        }
      }

      // 1. org_code_tenant_map
      const orgVal = byKey.get("org_code_tenant_map") || {};
      const aliases = (orgVal.aliases && typeof orgVal.aliases === "object" ? orgVal.aliases : {}) as Record<string, unknown>;
      setAliasRows(
        Object.entries(aliases)
          .map(([k, v]) => ({ orgCode: k, tenantOrgId: String(v || "") }))
          .sort((a, b) => a.orgCode.localeCompare(b.orgCode))
      );

      // 2. interface_only_fn_codes
      const ifaceVal = byKey.get("interface_only_fn_codes") || {};
      setIfaceFnCodes(Array.isArray(ifaceVal.fn_codes) ? ifaceVal.fn_codes.map(String) : []);

      // 3. fixed_stay_fee_config
      const fixedVal = byKey.get("fixed_stay_fee_config") || {};
      setRawFixedCfg({ ...fixedVal });
      setStrictCodeMatch(fixedVal.strict_code_match !== false);
      const rawItems = (fixedVal.fixed_fee_item_codes && typeof fixedVal.fixed_fee_item_codes === "object"
        ? fixedVal.fixed_fee_item_codes
        : {}) as Record<string, unknown>;
      const rawCats = (fixedVal.fixed_fee_category_codes && typeof fixedVal.fixed_fee_category_codes === "object"
        ? fixedVal.fixed_fee_category_codes
        : {}) as Record<string, unknown>;
      const nextItems: Record<string, string[]> = { CWF: [], HLF: [], ZCF: [], YLFW: [] };
      const nextCats: Record<string, string[]> = { CWF: [], HLF: [], ZCF: [], YLFW: [] };
      for (const fk of ["CWF", "HLF", "ZCF", "YLFW"]) {
        nextItems[fk] = Array.isArray(rawItems[fk]) ? (rawItems[fk] as unknown[]).map(String) : [];
        nextCats[fk] = Array.isArray(rawCats[fk]) ? (rawCats[fk] as unknown[]).map(String) : [];
      }
      setFeeItemCodes(nextItems);
      setFeeCatCodes(nextCats);

      // 4. consent_notice_config
      const consentVal = byKey.get("consent_notice_config") || {};
      const rawRules = Array.isArray(consentVal.item_file_rules) ? consentVal.item_file_rules : [];
      setConsentRules(
        rawRules.map((r: Record<string, unknown>) => ({
          std_item_id: String(r.std_item_id || ""),
          item_name: String(r.item_name || ""),
          item_codes: Array.isArray(r.item_codes) ? r.item_codes.map(String) : [],
          insur_codes: Array.isArray(r.insur_codes) ? r.insur_codes.map(String) : [],
          required_titles: Array.isArray(r.required_titles) ? r.required_titles.map(String) : [],
          category: (r.category === "transfusion" || r.category === "exam" ? r.category : "other") as ConsentRule["category"],
          count_by_distinct_dates: Boolean(r.count_by_distinct_dates),
          require_all_titles: Boolean(r.require_all_titles)
        }))
      );

      // 5. key_monitor_drug_config
      const kmdVal = byKey.get("key_monitor_drug_config") || {};
      setKmdCheckOverLimit(kmdVal.check_over_limit_insur !== false);
      setKmdCheckEarlySelfPay(Boolean(kmdVal.check_early_self_pay));
      const rawDrugs = (kmdVal.drugs && typeof kmdVal.drugs === "object" ? kmdVal.drugs : {}) as Record<
        string,
        Record<string, unknown>
      >;
      setDrugs(
        Object.entries(rawDrugs)
          .map(([code, info]) => ({
            code,
            drug_name: String(info.drug_name || code),
            suffix: String(info.suffix || ""),
            keywords: Array.isArray(info.keywords) ? info.keywords.map(String) : [],
            item_codes: Array.isArray(info.item_codes) ? info.item_codes.map(String) : [],
            insur_codes: Array.isArray(info.insur_codes) ? info.insur_codes.map(String) : [],
            limit_days: info.limit_days !== null && info.limit_days !== undefined ? String(info.limit_days) : ""
          }))
          .sort((a, b) => a.code.localeCompare(b.code))
      );
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "加载预出院基础字典失败", true);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const savePolicy = async (key: string, value: Record<string, unknown>, label: string) => {
    setBusy(key);
    try {
      const res = await apiFetch<{ snapshot_version: number }>(`/api/v1/rules/policies/${key}`, {
        method: "PUT",
        body: JSON.stringify({ scope_type: "global", scope_code: "ALL", policy_value: value, description: label })
      });
      onNotify(`「${label}」已保存并立即生效（版本 v${res.snapshot_version}）`);
      await loadAll();
      onSaved?.();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : `保存「${label}」失败`, true);
    } finally {
      setBusy("");
    }
  };

  // --- Org alias actions ---
  const addAliasRow = () => {
    const oc = newOrgCode.trim();
    const tid = newTenantId.trim();
    if (!oc || !tid) {
      onNotify("请输入院区编码与系统内院区标识", true);
      return;
    }
    setAliasRows((prev) => {
      const rest = prev.filter((r) => r.orgCode !== oc);
      return [...rest, { orgCode: oc, tenantOrgId: tid }].sort((a, b) => a.orgCode.localeCompare(b.orgCode));
    });
    setNewOrgCode("");
  };

  const saveAliases = async () => {
    const aliases: Record<string, string> = {};
    for (const r of aliasRows) {
      if (r.orgCode.trim() && r.tenantOrgId.trim()) {
        aliases[r.orgCode.trim()] = r.tenantOrgId.trim();
      }
    }
    await savePolicy("org_code_tenant_map", { aliases }, "院区机构码别名映射");
  };

  // --- Interface-only fn_codes actions ---
  const toggleFnCode = (code: string) => {
    setIfaceFnCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code].sort()
    );
  };

  const addCustomFnCode = () => {
    const c = customFnCode.trim();
    if (!c) return;
    if (!ifaceFnCodes.includes(c)) {
      setIfaceFnCodes((prev) => [...prev, c].sort());
    }
    setCustomFnCode("");
  };

  // --- Fixed stay fee dict actions ---
  const currentFeeCodes = useMemo(() => {
    const list = feeItemCodes[activeFeeKind] || [];
    const kw = feeCodeFilter.trim().toLowerCase();
    return kw ? list.filter((c) => c.toLowerCase().includes(kw)) : list;
  }, [feeItemCodes, activeFeeKind, feeCodeFilter]);

  const addBulkFeeCodes = () => {
    const toks = splitTokens(bulkFeeCodes);
    if (!toks.length) return;
    setFeeItemCodes((prev) => ({
      ...prev,
      [activeFeeKind]: Array.from(new Set([...(prev[activeFeeKind] || []), ...toks])).sort()
    }));
    setBulkFeeCodes("");
  };

  const addCategoryCode = () => {
    const c = newCatCode.trim();
    if (!c) return;
    setFeeCatCodes((prev) => ({
      ...prev,
      [activeFeeKind]: Array.from(new Set([...(prev[activeFeeKind] || []), c])).sort()
    }));
    setNewCatCode("");
  };

  const saveFixedStayFeeDict = async () => {
    await savePolicy(
      "fixed_stay_fee_config",
      {
        ...rawFixedCfg,
        strict_code_match: strictCodeMatch,
        fixed_fee_item_codes: feeItemCodes,
        fixed_fee_category_codes: feeCatCodes
      },
      "固定住院费用编码字典"
    );
  };

  // --- Consent rules actions ---
  const addConsentRule = () => {
    const nm = newRuleName.trim();
    const titles = splitTokens(newRuleTitles);
    const icodes = splitTokens(newRuleItemCodes);
    const mcodes = splitTokens(newRuleInsurCodes);
    if (!nm || (!icodes.length && !mcodes.length) || !titles.length) {
      onNotify("请填写项目名称、至少一个院内/医保编码以及至少一个文书标题", true);
      return;
    }
    setConsentRules((prev) => [
      ...prev,
      {
        std_item_id: "",
        item_name: nm,
        item_codes: icodes,
        insur_codes: mcodes,
        required_titles: titles,
        category: newRuleCategory,
        count_by_distinct_dates: newRuleCountDates,
        require_all_titles: newRuleAllTitles
      }
    ]);
    setNewRuleName("");
    setNewRuleItemCodes("");
    setNewRuleInsurCodes("");
    setNewRuleTitles("");
  };

  // --- Key monitor drug actions ---
  const filteredDrugs = useMemo(() => {
    const kw = drugFilter.trim().toLowerCase();
    if (!kw) return drugs;
    return drugs.filter(
      (d) =>
        d.code.toLowerCase().includes(kw) ||
        d.drug_name.toLowerCase().includes(kw) ||
        d.keywords.some((k) => k.toLowerCase().includes(kw))
    );
  }, [drugs, drugFilter]);

  const applyEditingDrug = () => {
    if (!editingDrug) return;
    const code = editingDrug.code.trim();
    if (!code || !editingDrug.drug_name.trim()) {
      onNotify("请填写词条编码和药品名称", true);
      return;
    }
    setDrugs((prev) => {
      const rest = prev.filter((d) => d.code !== code);
      return [...rest, { ...editingDrug, code, drug_name: editingDrug.drug_name.trim() }].sort((a, b) =>
        a.code.localeCompare(b.code)
      );
    });
    setEditingDrug(null);
  };

  const saveKmdConfig = async () => {
    const drugMap: Record<string, Record<string, unknown>> = {};
    for (const d of drugs) {
      let limitVal: number | null = null;
      if (d.limit_days.trim() !== "") {
        const parsed = Number.parseInt(d.limit_days.trim(), 10);
        if (!Number.isInteger(parsed) || parsed < 1) {
          onNotify(`药品 ${d.code} 的限用天数必须为正整数`, true);
          return;
        }
        limitVal = parsed;
      }
      drugMap[d.code] = {
        drug_name: d.drug_name,
        suffix: d.suffix || d.code.replace(/^107/, ""),
        keywords: d.keywords,
        item_codes: d.item_codes,
        insur_codes: d.insur_codes,
        limit_days: limitVal
      };
    }
    await savePolicy(
      "key_monitor_drug_config",
      {
        check_over_limit_insur: kmdCheckOverLimit,
        check_early_self_pay: kmdCheckEarlySelfPay,
        drugs: drugMap
      },
      "重点监控药限用天数配置"
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
          本页管理预出院及通用审核的基础字典，保存后立即生效，无需重启系统。
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void loadAll()} disabled={loading}>
          <RefreshCw size={13} /> {loading ? "刷新中..." : "刷新全部字典"}
        </button>
      </div>

      {/* Row 1: Org Alias + Interface-Only Boundary */}
      <div className="rs-policy-grid">
        {/* Card 1: org_code_tenant_map */}
        <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div>
            <strong style={{ fontSize: 14.5 }}>院区机构码映射</strong>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              将医院接口传来的院区编码（如 <code>1001</code>）对应到系统内的院区标识，返回结果时仍保留医院原编码。
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <input
              className="input"
              style={{ width: 130 }}
              placeholder="医院院区编码"
              value={newOrgCode}
              onChange={(e) => setNewOrgCode(e.target.value)}
            />
            <span style={{ alignSelf: "center", fontSize: 12, color: "var(--text-muted)" }}>→</span>
            <input
              className="input"
              style={{ width: 140 }}
              placeholder="系统内院区标识"
              value={newTenantId}
              onChange={(e) => setNewTenantId(e.target.value)}
            />
            <button type="button" className="btn btn-sm" onClick={addAliasRow}>
              <Plus size={12} /> 添加
            </button>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="table" style={{ fontSize: 12 }}>
              <thead>
                <tr>
                  <th>医院院区编码</th>
                  <th>系统内院区标识</th>
                  <th style={{ width: 64 }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {aliasRows.map((row) => (
                  <tr key={row.orgCode}>
                    <td className="tabular"><strong>{row.orgCode}</strong></td>
                    <td>
                      <input
                        className="input"
                        style={{ padding: "3px 6px", fontSize: 12 }}
                        value={row.tenantOrgId}
                        onChange={(e) =>
                          setAliasRows((prev) =>
                            prev.map((r) => (r.orgCode === row.orgCode ? { ...r, tenantOrgId: e.target.value } : r))
                          )
                        }
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: "2px 6px" }}
                        onClick={() => setAliasRows((prev) => prev.filter((r) => r.orgCode !== row.orgCode))}
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
                {aliasRows.length === 0 && (
                  <tr>
                    <td colSpan={3} style={{ color: "var(--text-muted)", textAlign: "center" }}>暂无映射</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy === "org_code_tenant_map"}
              onClick={() => void saveAliases()}
            >
              <Save size={12} /> 保存机构码映射
            </button>
          </div>
        </div>

        {/* Card 2: interface_only_fn_codes */}
        <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div>
            <strong style={{ fontSize: 14.5 }}>仅跑场景规则的业务环节</strong>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              勾选的业务环节只检查整单规则，自动跳过单项医嘱规则以及排斥/合并检查，避免跨环节误拦。
            </div>
          </div>
          <div className="rs-chip-row" style={{ gap: 6 }}>
            {COMMON_FN_CODES.map((fn) => {
              const active = ifaceFnCodes.includes(fn.code);
              return (
                <button
                  key={fn.code}
                  type="button"
                  onClick={() => toggleFnCode(fn.code)}
                  className={`pill ${active ? "pill-blue" : ""}`}
                  style={{
                    cursor: "pointer",
                    border: active ? "1px solid #2563eb" : "1px solid #cbd5e1",
                    background: active ? "#eff6ff" : "#fff",
                    color: active ? "#1d4ed8" : "var(--text-sub)",
                    fontSize: 11.5,
                    padding: "3px 8px"
                  }}
                >
                  {active ? "✓ " : ""}
                  {fn.code} {fn.label}
                </button>
              );
            })}
          </div>
          {ifaceFnCodes.filter((c) => !COMMON_FN_CODES.some((x) => x.code === c)).length > 0 && (
            <div className="rs-chip-row">
              {ifaceFnCodes
                .filter((c) => !COMMON_FN_CODES.some((x) => x.code === c))
                .map((c) => (
                  <span key={c} className="pill pill-purple" style={{ fontSize: 11.5 }}>
                    {c}
                    <button
                      type="button"
                      onClick={() => toggleFnCode(c)}
                      style={{ border: 0, background: "transparent", cursor: "pointer", marginLeft: 4, padding: 0, display: "inline-flex" }}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
            </div>
          )}
          <div style={{ display: "flex", gap: 6 }}>
            <input
              className="input"
              style={{ width: 160 }}
              placeholder="其他业务环节编号"
              value={customFnCode}
              onChange={(e) => setCustomFnCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") addCustomFnCode();
              }}
            />
            <button type="button" className="btn btn-sm" onClick={addCustomFnCode}>
              <Plus size={12} /> 添加
            </button>
          </div>
          <div>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy === "interface_only_fn_codes"}
              onClick={() => void savePolicy("interface_only_fn_codes", { fn_codes: ifaceFnCodes }, "接口级审核边界")}
            >
              <Save size={12} /> 保存业务环节范围（{ifaceFnCodes.length} 个）
            </button>
          </div>
        </div>
      </div>

      {/* Card 3: fixed_stay_fee_config item/category dictionary */}
      <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
          <div>
            <strong style={{ fontSize: 14.5 }}>住院固定费用编码字典（床位/护理/诊查/医废）</strong>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              开启后，床位/护理/诊查费仅按下方编码与大类码精确识别，不再误把“会阴护理 / 引流管护理”等专项护理算进来。
            </div>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={strictCodeMatch}
              onChange={(e) => setStrictCodeMatch(e.target.checked)}
            />
            <strong>严格按编码识别（推荐）</strong>
          </label>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {FEE_KINDS.map((fk) => (
            <button
              key={fk.key}
              type="button"
              className={`btn btn-sm ${activeFeeKind === fk.key ? "btn-primary" : ""}`}
              onClick={() => setActiveFeeKind(fk.key)}
            >
              {fk.label}（{(feeItemCodes[fk.key] || []).length}）
            </button>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 12 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-sub)" }}>
              费用大类编码（{FEE_KINDS.find((x) => x.key === activeFeeKind)?.label}）
            </div>
            <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
              {FEE_KINDS.find((x) => x.key === activeFeeKind)?.desc}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                className="input"
                placeholder="如 110"
                value={newCatCode}
                onChange={(e) => setNewCatCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addCategoryCode();
                }}
              />
              <button type="button" className="btn btn-sm" onClick={addCategoryCode}>添加</button>
            </div>
            <div className="rs-chip-row">
              {(feeCatCodes[activeFeeKind] || []).map((c) => (
                <span key={c} className="pill pill-blue" style={{ fontSize: 12 }}>
                  {c}
                  <button
                    type="button"
                    onClick={() =>
                      setFeeCatCodes((prev) => ({
                        ...prev,
                        [activeFeeKind]: (prev[activeFeeKind] || []).filter((x) => x !== c)
                      }))
                    }
                    style={{ border: 0, background: "transparent", cursor: "pointer", marginLeft: 4, padding: 0, display: "inline-flex" }}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              {(feeCatCodes[activeFeeKind] || []).length === 0 && (
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>暂无大类编码</span>
              )}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-sub)" }}>
                收费项目 / 医保编码（{FEE_KINDS.find((x) => x.key === activeFeeKind)?.label}）共 {(feeItemCodes[activeFeeKind] || []).length} 项
              </span>
              <div style={{ position: "relative", width: 200 }}>
                <Search size={12} style={{ position: "absolute", left: 8, top: 9, color: "var(--text-muted)" }} />
                <input
                  className="input"
                  style={{ paddingLeft: 26, fontSize: 12 }}
                  placeholder="过滤编码..."
                  value={feeCodeFilter}
                  onChange={(e) => setFeeCodeFilter(e.target.value)}
                />
              </div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                className="input"
                placeholder="批量粘贴编码（支持逗号/空格/换行分隔）"
                value={bulkFeeCodes}
                onChange={(e) => setBulkFeeCodes(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addBulkFeeCodes();
                }}
              />
              <button type="button" className="btn btn-sm" onClick={addBulkFeeCodes}>
                <Plus size={12} /> 添加编码
              </button>
            </div>
            <div
              className="rs-chip-row"
              style={{ maxHeight: 150, overflowY: "auto", padding: 8, border: "1px solid #e2e8f0", borderRadius: 8 }}
            >
              {currentFeeCodes.map((code) => (
                <span key={code} className="pill" style={{ fontSize: 11.5, background: "#f8fafc", border: "1px solid #cbd5e1" }}>
                  <span className="tabular">{code}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setFeeItemCodes((prev) => ({
                        ...prev,
                        [activeFeeKind]: (prev[activeFeeKind] || []).filter((x) => x !== code)
                      }))
                    }
                    style={{ border: 0, background: "transparent", cursor: "pointer", marginLeft: 4, padding: 0, display: "inline-flex" }}
                  >
                    <X size={10} />
                  </button>
                </span>
              ))}
              {currentFeeCodes.length === 0 && (
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>无匹配编码</span>
              )}
            </div>
          </div>
        </div>

        <div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy === "fixed_stay_fee_config"}
            onClick={() => void saveFixedStayFeeDict()}
          >
            <Save size={12} /> 保存固定费用编码字典
          </button>
        </div>
      </div>

      {/* Card 4: consent_notice_config */}
      <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        <div>
          <strong style={{ fontSize: 14.5 }}>需核查知情同意书的项目清单</strong>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            仅命中下方编码的血制品/大型检查才核查知情同意书，避免凝血酶原时间测定等普通检验误报。
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table className="table" style={{ fontSize: 12 }}>
            <thead>
              <tr>
                <th>项目名称</th>
                <th>类别</th>
                <th>院内编码</th>
                <th>医保编码</th>
                <th>必需文书标题</th>
                <th>选项</th>
                <th style={{ width: 64 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {consentRules.map((r, i) => (
                <tr key={`${r.item_name}-${i}`}>
                  <td><strong>{r.item_name}</strong></td>
                  <td>
                    <span className={`pill ${r.category === "transfusion" ? "pill-red" : "pill-blue"}`}>
                      {r.category === "transfusion" ? "输血" : r.category === "exam" ? "大型检查" : "其他"}
                    </span>
                  </td>
                  <td className="tabular">{r.item_codes.join(", ") || "—"}</td>
                  <td className="tabular">{r.insur_codes.join(", ") || "—"}</td>
                  <td>{r.required_titles.join(" / ")}</td>
                  <td style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    {r.count_by_distinct_dates ? "按日核对份数 " : ""}
                    {r.require_all_titles ? "全标题必需" : "任一标题满足"}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: "2px 6px" }}
                      onClick={() => setConsentRules((prev) => prev.filter((_, idx) => idx !== i))}
                    >
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
              ))}
              {consentRules.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ color: "var(--text-muted)", textAlign: "center" }}>
                    暂无配置规则（将回退至关键字匹配模式）
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8, padding: 10, background: "#f8fafc", borderRadius: 8 }}>
          <input className="input" placeholder="项目名称（如滤白红细胞悬液）" value={newRuleName} onChange={(e) => setNewRuleName(e.target.value)} />
          <select className="input" value={newRuleCategory} onChange={(e) => setNewRuleCategory(e.target.value as ConsentRule["category"])}>
            <option value="transfusion">输血</option>
            <option value="exam">大型检查</option>
            <option value="other">其他</option>
          </select>
          <input className="input" placeholder="院内编码（逗号分隔）" value={newRuleItemCodes} onChange={(e) => setNewRuleItemCodes(e.target.value)} />
          <input className="input" placeholder="医保编码（逗号分隔）" value={newRuleInsurCodes} onChange={(e) => setNewRuleInsurCodes(e.target.value)} />
          <input className="input" placeholder="文书标题（如输血记录,输血治疗知情同意书）" value={newRuleTitles} onChange={(e) => setNewRuleTitles(e.target.value)} />
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
              <input type="checkbox" checked={newRuleCountDates} onChange={(e) => setNewRuleCountDates(e.target.checked)} />
              按日份数
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
              <input type="checkbox" checked={newRuleAllTitles} onChange={(e) => setNewRuleAllTitles(e.target.checked)} />
              全标题必需
            </label>
            <button type="button" className="btn btn-sm" onClick={addConsentRule}>
              <Plus size={12} /> 添加规则
            </button>
          </div>
        </div>

        <div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy === "consent_notice_config"}
            onClick={() => void savePolicy("consent_notice_config", { item_file_rules: consentRules }, "知情同意书项目-文书规则")}
          >
            <Save size={12} /> 保存知情书规则（{consentRules.length} 条）
          </button>
        </div>
      </div>

      {/* Card 5: key_monitor_drug_config */}
      <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
          <div>
            <strong style={{ fontSize: 14.5 }}>重点监控药品限用天数清单</strong>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              配置各重点监控药的医保报销限用天数、关联编码及超限提醒开关。
            </div>
          </div>
          <div style={{ display: "flex", gap: 14, fontSize: 12.5 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input type="checkbox" checked={kmdCheckOverLimit} onChange={(e) => setKmdCheckOverLimit(e.target.checked)} />
              超限用天数仍按医保计费时拦截
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input type="checkbox" checked={kmdCheckEarlySelfPay} onChange={(e) => setKmdCheckEarlySelfPay(e.target.checked)} />
              限用天数内提前转自费时提醒
            </label>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <div style={{ position: "relative", width: 260 }}>
            <Search size={13} style={{ position: "absolute", left: 9, top: 9, color: "var(--text-muted)" }} />
            <input
              className="input"
              style={{ paddingLeft: 28, fontSize: 12 }}
              placeholder="搜索规则编号 / 药名 / 关键词..."
              value={drugFilter}
              onChange={(e) => setDrugFilter(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              setEditingDrug({
                code: "",
                drug_name: "",
                suffix: "",
                keywords: [],
                item_codes: [],
                insur_codes: [],
                limit_days: "14"
              })
            }
          >
            <Plus size={12} /> 新增药品规则
          </button>
        </div>

        {editingDrug && (
          <div style={{ padding: 12, borderRadius: 8, border: "1px solid #bfdbfe", background: "#eff6ff", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
            <input
              className="input"
              placeholder="药品规则编号（如 107X01）"
              value={editingDrug.code}
              onChange={(e) => setEditingDrug({ ...editingDrug, code: e.target.value })}
            />
            <input
              className="input"
              placeholder="药品通用名"
              value={editingDrug.drug_name}
              onChange={(e) => setEditingDrug({ ...editingDrug, drug_name: e.target.value })}
            />
            <input
              className="input tabular"
              type="number"
              min={1}
              placeholder="限用天数（如 10）"
              value={editingDrug.limit_days}
              onChange={(e) => setEditingDrug({ ...editingDrug, limit_days: e.target.value })}
            />
            <input
              className="input"
              placeholder="匹配关键词（逗号分隔）"
              value={editingDrug.keywords.join(",")}
              onChange={(e) => setEditingDrug({ ...editingDrug, keywords: splitTokens(e.target.value) })}
            />
            <input
              className="input"
              placeholder="院内编码（逗号分隔）"
              value={editingDrug.item_codes.join(",")}
              onChange={(e) => setEditingDrug({ ...editingDrug, item_codes: splitTokens(e.target.value) })}
            />
            <input
              className="input"
              placeholder="医保编码（逗号分隔）"
              value={editingDrug.insur_codes.join(",")}
              onChange={(e) => setEditingDrug({ ...editingDrug, insur_codes: splitTokens(e.target.value) })}
            />
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <button type="button" className="btn btn-sm btn-primary" onClick={applyEditingDrug}>应用</button>
              <button type="button" className="btn btn-sm" onClick={() => setEditingDrug(null)}>取消</button>
            </div>
          </div>
        )}

        <div style={{ overflowX: "auto", maxHeight: 340, overflowY: "auto" }}>
          <table className="table" style={{ fontSize: 12 }}>
            <thead>
              <tr>
                <th>药品规则编号</th>
                <th>药品名称</th>
                <th>限用天数</th>
                <th>匹配关键词</th>
                <th>院内编码数</th>
                <th style={{ width: 110 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {filteredDrugs.map((d) => (
                <tr key={d.code}>
                  <td className="tabular"><strong>{d.code}</strong></td>
                  <td>{d.drug_name}</td>
                  <td className="tabular">
                    {d.limit_days ? <span className="pill pill-amber">{d.limit_days} 天</span> : "—"}
                  </td>
                  <td style={{ color: "var(--text-muted)" }}>{d.keywords.join(" / ")}</td>
                  <td className="tabular">{d.item_codes.length}</td>
                  <td style={{ display: "flex", gap: 4 }}>
                    <button type="button" className="btn btn-sm" style={{ padding: "2px 6px" }} onClick={() => setEditingDrug({ ...d })}>
                      编辑
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: "2px 6px" }}
                      onClick={() => setDrugs((prev) => prev.filter((x) => x.code !== d.code))}
                    >
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
              ))}
              {filteredDrugs.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ color: "var(--text-muted)", textAlign: "center" }}>暂无匹配药品配置</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy === "key_monitor_drug_config"}
            onClick={() => void saveKmdConfig()}
          >
            <Save size={12} /> 保存重点监控药配置（{drugs.length} 种）
          </button>
        </div>
      </div>
    </div>
  );
};
