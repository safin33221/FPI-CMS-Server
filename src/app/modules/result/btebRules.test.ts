import assert from "node:assert/strict";
import {
    calculateWeightedCgpa,
    evaluatePromotionOutcome,
    parseReferredSubjectCodes,
} from "./btebRules.js";

// 1. Parser tests
const parsed = parseReferredSubjectCodes("25912(T), 28511(P), 25913(T,P), 25914(TC), 25915(PC)");
assert.deepEqual(parsed, [
    { subjectCode: "25912", failType: "T" },
    { subjectCode: "28511", failType: "P" },
    { subjectCode: "25913", failType: "TP" },
    { subjectCode: "25914", failType: "TC" },
    { subjectCode: "25915", failType: "PC" },
]);

// 2. 2022 Sem 1-5: 2 passed vs 1 passed
assert.equal(
    evaluatePromotionOutcome({
        regulation: "REGULATION_2022",
        semesterNumber: 3,
        status: "REFERRED",
        passedSubjects: 2,
        referredCount: 3,
        hasTcPcFail: false,
    }),
    "PROMOTED_WITH_REFERRED"
);

assert.equal(
    evaluatePromotionOutcome({
        regulation: "REGULATION_2022",
        semesterNumber: 3,
        status: "DROPPED",
        passedSubjects: 1,
        referredCount: 4,
        hasTcPcFail: false,
    }),
    "DROPPED_RETAINED"
);

// 3. 2022 Sem 6: <= 12 backlogs vs > 12 backlogs
assert.equal(
    evaluatePromotionOutcome({
        regulation: "REGULATION_2022",
        semesterNumber: 6,
        status: "REFERRED",
        passedSubjects: 3,
        referredCount: 2,
        hasTcPcFail: false,
        totalPendingBacklogsSem1To6: 12,
    }),
    "PROMOTED_WITH_REFERRED"
);

assert.equal(
    evaluatePromotionOutcome({
        regulation: "REGULATION_2022",
        semesterNumber: 6,
        status: "REFERRED",
        passedSubjects: 3,
        referredCount: 2,
        hasTcPcFail: false,
        totalPendingBacklogsSem1To6: 13,
    }),
    "DROPPED_RETAINED"
);

// 4. 2022 Sem 7 -> 8
assert.equal(
    evaluatePromotionOutcome({
        regulation: "REGULATION_2022",
        semesterNumber: 7,
        status: "REFERRED",
        passedSubjects: 1,
        referredCount: 5,
        hasTcPcFail: false,
    }),
    "PROMOTED_WITH_REFERRED"
);

// 5. 2016: 3 referred vs 4 referred
assert.equal(
    evaluatePromotionOutcome({
        regulation: "REGULATION_2016",
        semesterNumber: 4,
        status: "REFERRED",
        passedSubjects: 3,
        referredCount: 3,
        hasTcPcFail: false,
    }),
    "PROMOTED_WITH_REFERRED"
);

assert.equal(
    evaluatePromotionOutcome({
        regulation: "REGULATION_2016",
        semesterNumber: 4,
        status: "DROPPED",
        passedSubjects: 2,
        referredCount: 4,
        hasTcPcFail: false,
    }),
    "DROPPED_RETAINED"
);

// 6. TC/PC fail
assert.equal(
    evaluatePromotionOutcome({
        regulation: "REGULATION_2022",
        semesterNumber: 2,
        status: "REFERRED",
        passedSubjects: 5,
        referredCount: 1,
        hasTcPcFail: true,
    }),
    "DROPPED_RETAINED"
);

// 7. WITHHELD
assert.equal(
    evaluatePromotionOutcome({
        regulation: "REGULATION_2022",
        semesterNumber: 7,
        status: "WITHHELD",
        passedSubjects: 0,
        referredCount: 0,
        hasTcPcFail: false,
    }),
    "HELD_PENDING_RESULT"
);

// 8. 8th-sem pending backlog graduation block
assert.equal(
    evaluatePromotionOutcome({
        regulation: "REGULATION_2022",
        semesterNumber: 8,
        status: "PASSED",
        passedSubjects: 1,
        referredCount: 0,
        hasTcPcFail: false,
        totalPendingBacklogsSem1To7: 1,
    }),
    "COMPLETED_WITH_PENDING_REFERRED"
);

assert.equal(
    evaluatePromotionOutcome({
        regulation: "REGULATION_2022",
        semesterNumber: 8,
        status: "PASSED",
        passedSubjects: 1,
        referredCount: 0,
        hasTcPcFail: false,
        totalPendingBacklogsSem1To7: 0,
    }),
    "GRADUATED"
);

// 9. Weighted CGPA formula
const allEight = [
    { semesterNumber: 1, gpa: 3.5, status: "PASSED" as const },
    { semesterNumber: 2, gpa: 3.5, status: "PASSED" as const },
    { semesterNumber: 3, gpa: 3.6, status: "PASSED" as const },
    { semesterNumber: 4, gpa: 3.6, status: "PASSED" as const },
    { semesterNumber: 5, gpa: 3.8, status: "PASSED" as const },
    { semesterNumber: 6, gpa: 3.8, status: "PASSED" as const },
    { semesterNumber: 7, gpa: 3.9, status: "PASSED" as const },
    { semesterNumber: 8, gpa: 4.0, status: "PASSED" as const },
];
// 3.5*0.05 + 3.5*0.05 + 3.6*0.1 + 3.6*0.1 + 3.8*0.2 + 3.8*0.2 + 3.9*0.2 + 4.0*0.1
// = 0.175 + 0.175 + 0.36 + 0.36 + 0.76 + 0.76 + 0.78 + 0.40 = 3.77
assert.equal(calculateWeightedCgpa(allEight, 0), 3.77);
assert.equal(calculateWeightedCgpa(allEight, 1), null);

console.log("All BTEB rules unit tests passed!");
