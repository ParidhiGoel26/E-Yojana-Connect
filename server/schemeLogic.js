const clean = (v) => String(v ?? '').trim().toLowerCase();

const findSchemes = async (pool, formData) => {
  try {
    const age = parseInt(formData.age, 10);
    const income = parseFloat(String(formData.income).replace(/,/g, ''));
    const gender = clean(formData.gender);
    const caste = clean(formData.caste) || 'none';
    const isMinority = clean(formData.isMinority) === 'yes';
    const isPhysicallyChallenged = clean(formData.isPhysicallyChallenged) === 'yes';

    if (Number.isNaN(age) || Number.isNaN(income)) {
      return { matchingSchemes: [], bestMatchingScheme: null };
    }

    // A scheme's "no" for Minority_Group / Physically_Challenged means the scheme has no such
    // requirement, so it is open to everyone. "yes" means the applicant must belong to that group.
    // Caste "general" / "all" means open to every category.
    const query = `
      SELECT scheme_Name, Income, Benefits, Beneficiaries, Ministry, Min_age, Max_age, Gender, Caste, Minority_Group, Physically_Challenged, COALESCE(apply_url, source_url) AS apply_link,
             scheme_name_hi, ministry_hi, benefits_hi, beneficiaries_hi, documents, verify_status
      FROM schemes
      WHERE status = 'active'
        AND ? BETWEEN Min_age AND Max_age
        AND ? <= Income
        AND (LOWER(Gender) IN ('both', 'all') OR LOWER(Gender) = ? OR ? NOT IN ('male', 'female'))
        AND (LOWER(Caste) IN ('general', 'all', 'any') OR LOWER(Caste) = ?)
        AND (LOWER(Minority_Group) <> 'yes' OR ? = 1)
        AND (LOWER(Physically_Challenged) <> 'yes' OR ? = 1)
    `;

    const queryParams = [
      age,
      income,
      gender,
      gender,
      caste,
      isMinority ? 1 : 0,
      isPhysicallyChallenged ? 1 : 0,
    ];

    const [rows] = await pool.query(query, queryParams);

    // Specificity: the more a scheme is tailored to the applicant's situation, the better the match.
    const specificity = (r) =>
      (['general', 'all', 'any'].includes(String(r.Caste).toLowerCase()) ? 0 : 2) +
      (String(r.Minority_Group).toLowerCase() === 'yes' ? 2 : 0) +
      (String(r.Physically_Challenged).toLowerCase() === 'yes' ? 2 : 0) +
      (['male', 'female'].includes(String(r.Gender).toLowerCase()) ? 1 : 0) +
      (r.Max_age - r.Min_age <= 30 ? 1 : 0);
    rows.sort((a, b) => specificity(b) - specificity(a) || Math.abs(income - a.Income) - Math.abs(income - b.Income));

    const OPEN_INCOME = 100000000;
    const isOpenCaste = (c) => ['general', 'all', 'any'].includes(String(c).toLowerCase());

    // Structured, language-neutral reasons; the website translates them.
    const whyMatched = (r) => {
      const why = [{ key: 'why.age', age, min: r.Min_age, max: r.Max_age }];
      if (r.Income < OPEN_INCOME) why.push({ key: 'why.income', income, limit: r.Income });
      else why.push({ key: 'why.incomeOpen' });
      if (!isOpenCaste(r.Caste)) why.push({ key: 'why.caste', caste: String(r.Caste).toUpperCase() });
      if (['male', 'female'].includes(String(r.Gender).toLowerCase())) why.push({ key: 'why.gender', gender: String(r.Gender).toLowerCase() });
      if (String(r.Minority_Group).toLowerCase() === 'yes') why.push({ key: 'why.minority' });
      if (String(r.Physically_Challenged).toLowerCase() === 'yes') why.push({ key: 'why.disability' });
      return why;
    };

    // Typical documents derived from the scheme's own rules. If an admin entered a custom list, that is used instead.
    const documentsFor = (r) => {
      const keys = ['doc.aadhaar', 'doc.bank'];
      if (r.Min_age > 0 || r.Max_age < 100) keys.push('doc.age');
      if (r.Income < OPEN_INCOME) keys.push('doc.income');
      if (!isOpenCaste(r.Caste)) keys.push('doc.caste');
      if (String(r.Minority_Group).toLowerCase() === 'yes') keys.push('doc.minority');
      if (String(r.Physically_Challenged).toLowerCase() === 'yes') keys.push('doc.disability');
      return keys;
    };

    let bestMatchingScheme = null;
    let leastDifference = Infinity;

    const matchingSchemes = rows.map((row) => {
      const incomeDifference = Math.abs(income - row.Income);
      const item = {
        schemeName: row.scheme_Name,
        incomeDifference,
        schemeBefinits: row.Benefits,
        schemeBenificiaries: row.Beneficiaries,
        schemeMinistry: row.Ministry,
        schemeLink: row.apply_link || null,
        schemeNameHi: row.scheme_name_hi || null,
        schemeMinistryHi: row.ministry_hi || null,
        schemeBefinitsHi: row.benefits_hi || null,
        schemeBenificiariesHi: row.beneficiaries_hi || null,
        whyMatched: whyMatched(row),
        documents: documentsFor(row),
        customDocuments: row.documents ? String(row.documents).split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : null,
        verifyStatus: row.verify_status || null,
      };
      if (!bestMatchingScheme) bestMatchingScheme = item; // rows are already sorted best-first
      return item;
    });

    return { matchingSchemes, bestMatchingScheme };
  } catch (error) {
    console.error('Error processing form data:', error);
    throw new Error('Internal server error');
  }
};

module.exports = {
  findSchemes,
};
