export interface HeadquartersRow {
    id: number
    code: string
    name: string
    category: 'HEADQUARTERS' | 'FUND'
    ownerOrgId: number
    orgName: string | null
    directorName: string | null
    managerName: string | null
    districtName: string | null
    startDate: string | null
    endDate: string | null
    status: string | null
    editable: boolean
    ownProject: boolean
    memberProject: boolean
    managerProject: boolean
    serviceFieldCode: string | null
    objectCodes: string[]
    brandCodes: string[]
}

export interface HeadquartersQuery {
    workstage?: 'delivery' | 'closure' | 'finance'
    workState?: string
    materialOwner?: string
    projectId?: number
    page: number
    pageSize: number
    keyword?: string
    category?: HeadquartersRow['category']
    owner?: string
    serviceFieldCode?: string
    objectCode?: string
    brandCode?: string
    regionCode?: string | null
    status?: string
    dateFrom?: string
    dateTo?: string
}

export interface HeadquartersDraft {
    name: string
    category: HeadquartersRow['category']
    signingEntity?: string | null
    partnerNameSnapshot?: string | null
    partnerId?: number | null
    districtCode?: string | null
    startDate?: string | null
    endDate?: string | null
    purpose?: string | null
    contractAmount?: string | null
}

export interface HeadquartersMembershipInput {
    version: number
    managerId: number | null
    signerId: number | null
    members: { userId: number; role: 'MEMBER' | 'SUPERVISOR' }[]
}

export interface HeadquartersMembers extends HeadquartersMembershipInput {
    id: number
    ownerOrgId: number
    candidates: { id: number; name: string; isSupervisor: boolean }[]
}

type CodeOption = { code: string; name: string }
export interface HeadquartersDimensionOptions {
    serviceFields: CodeOption[]
    objectTypes: CodeOption[]
    brands: CodeOption[]
}
export interface HeadquartersDimensions {
    id: number
    version: number
    districtCode: string | null
    serviceFieldCode: string | null
    objectCodes: string[]
    brandCodes: string[]
}

export interface HeadquartersMilestone {
    title: string
    dueDate: string
}
export interface HeadquartersPlanDraft {
    version: number
    summary: string
    milestones: HeadquartersMilestone[]
}
export interface HeadquartersPlanDetails {
    id: number
    name: string
    status: string | null
    version: number
    startDate: string | null
    endDate: string | null
    canEdit: boolean
    canStart: boolean
    plan: {
        summary: string
        milestones: HeadquartersMilestone[]
        confirmedAt: string | null
        confirmedByName: string | null
    } | null
}

export interface HeadquartersMetric {
    id: number | null
    name: string
    unit: string
    definition: string
    standardId: number | null
}

export type HeadquartersTargetInput =
    { kind: 'QUANTITATIVE'; quantity: string } | { kind: 'QUALITATIVE'; criterion: string }

export interface HeadquartersMetrics {
    version: number
    canEdit: boolean
    rows: (HeadquartersMetric & {
        id: number
        standardCode: string | null
        standardName: string | null
        standardDefinition: string | null
        progress:
            | { kind: 'QUANTITATIVE'; effectiveQuantity: string; completionRate: string }
            | { kind: 'QUALITATIVE'; confirmedFacts: number; evaluation: 'UNASSESSED' }
            | null
        target: {
            kind: 'QUANTITATIVE' | 'QUALITATIVE'
            quantity: string | null
            criterion: string | null
        } | null
    })[]
    standards: { id: number; code: string; name: string; definition: string; unit: string }[]
}

export interface OutcomeReviewSnapshot {
    metricName: string
    unit: string
    serviceDate: string
    sourceDescription: string
    sourceKey?: string | null
    replacesId?: number | null
    correctionReason?: string | null
    quantity: string | null
    description: string | null
}
export interface OutcomeReviewState {
    canSubmit: boolean
    version: number
    candidates: { id: number; name: string }[]
    history: {
        round: number
        status: string
        reason: string | null
        reviewerName: string
        snapshot: OutcomeReviewSnapshot
    }[]
}
export interface OutcomeReviewTask {
    id: number
    round: number
    snapshot: OutcomeReviewSnapshot
    projectName: string
    authorName: string
}

export interface HeadquartersOutcomes {
    canCreate: boolean
    startDate: string | null
    endDate: string | null
    options: { id: number; name: string; unit: string; kind: 'QUANTITATIVE' | 'QUALITATIVE' }[]
    rows: {
        id: number
        metricId: number
        version: number
        metricName: string
        unit: string
        serviceDate: string
        sourceDescription: string
        sourceKey: string | null
        replacesId: number | null
        correctionReason: string | null
        quantity: string | null
        description: string | null
        status: string
    }[]
}

export type HeadquartersAllocationRow = { id: number; amount: string }
type HeadquartersAllocationInputRow = HeadquartersAllocationRow & { name: string }
export type HeadquartersChangeValue =
    | { kind: 'AMOUNT'; amount: string; rows: HeadquartersAllocationRow[] }
    | { kind: 'PERIOD'; startDate: string; endDate: string }
    | {
          kind: 'TARGET'
          metricId: number
          metricName: string
          targetKind: 'QUANTITATIVE' | 'QUALITATIVE'
          quantity: string | null
          criterion: string | null
      }
export interface HeadquartersChangeRow {
    id: number
    projectName?: string
    before: HeadquartersChangeValue
    after: HeadquartersChangeValue
    reason: string
    baseVersion: number
    resultingVersion: number | null
    status: 'PENDING' | 'APPROVED' | 'RETURNED'
    reviewReason: string | null
}
export interface HeadquartersChanges {
    installments: HeadquartersAllocationInputRow[]
    effectiveAmount: string | null
    financialCandidates: { id: number; name: string }[]
    rows: HeadquartersChangeRow[]
    canSubmit: boolean
    version: number
    candidates: { id: number; name: string }[]
    startDate: string | null
    endDate: string | null
}
export type HeadquartersChangeInput =
    | { kind: 'AMOUNT'; amount: string; allocation: HeadquartersAllocationRow[] }
    | { kind: 'PERIOD'; startDate: string; endDate: string }
    | { kind: 'TARGET'; metricId: number; quantity: string }
    | { kind: 'TARGET'; metricId: number; criterion: string }

export interface HeadquartersMaterialItem {
    id: number
    name: string
    required: boolean
    responsibleId: number
    responsibleName: string
    canUpload: boolean
    file: {
        revision: number
        name: string
        size: number
        uploadedAt: string
        reviewStatus: 'ACCEPTED' | 'RETURNED' | null
        reviewReason: string | null
        checkedAt: string | null
        checkedBy: number | null
        checkedByName: string | null
    } | null
}
export interface HeadquartersMaterials {
    canManage: boolean
    canCheck: boolean
    rows: HeadquartersMaterialItem[]
    candidates: { id: number; name: string }[]
}

export interface HeadquartersAssessments {
    canRecord: boolean
    rows: {
        id: number
        phase: 'MIDTERM' | 'CLOSURE'
        subject: string
        assessmentDate: string
        conclusion: string
        notes: string | null
        recordedByName: string
        hasAttachment: boolean
    }[]
    candidates: { id: number; materialName: string; name: string; revision: number }[]
}

export interface HeadquartersClosure {
    financialCandidates: { id: number; name: string }[]
    installments: HeadquartersAllocationInputRow[]
    status: string | null
    version: number
    baselineAmount: string | null
    canSubmit: boolean
    candidates: { id: number; name: string }[]
    ready: {
        material: { id: number; name: string; status: 'MISSING' | 'UNCHECKED' | 'RETURNED' }[]
        pendingChanges: { id: number }[]
        pendingOutcomes: { id: number; name: string }[]
        shortfalls: {
            metricId: number
            name: string
            unit: string
            quantity: string
            target: string
        }[]
    } | null
    rows: {
        id: number
        status: 'PENDING' | 'APPROVED' | 'RETURNED'
        report: string
        actualDate: string
        actualAmount: string
        baselineAmount: string | null
        differenceReason: string | null
        shortfallReason: string | null
        reviewReason: string | null
    }[]
}

export interface HeadquartersTermination {
    status: string | null
    canSubmit: boolean
    version: number
    candidates: { id: number; name: string }[]
    rows: {
        id: number
        reason: string
        status: 'PENDING' | 'APPROVED' | 'RETURNED'
        reviewReason: string | null
        decidedAt: string | null
    }[]
}
export type HeadquartersDispositionTask =
    | {
          id: number
          projectName: string
          kind: 'CLOSURE'
          snapshot?: {
              allocation?: {
                  before: HeadquartersAllocationRow[]
                  after: HeadquartersAllocationRow[]
              }
          }
          report: string
          actualDate: string
          actualAmount: string
          baselineAmount: string | null
          differenceReason: string | null
          shortfallReason: string | null
      }
    | { id: number; projectName: string; kind: 'TERMINATION'; reason: string }

export interface HeadquartersInstallmentInput {
    id: number | null
    name: string
    amount: string
    dueDate: string | null
    condition?: string
    isTail: boolean
}
export interface HeadquartersInstallments {
    initialReceivable: string | null
    paid: string
    balance: string | null
    asOf: string
    overdue: string
    paidRatio: string | null
    tailMaterials: 'NOT_CONFIGURED' | 'INCOMPLETE' | 'READY' | null
    canConfirmDate: boolean
    overpaid: boolean
    canReceive: boolean
    version: number
    status: string | null
    receivable: string | null
    total: string
    canEdit: boolean
    rows: (Omit<HeadquartersInstallmentInput, 'condition'> & {
        id: number
        condition: string | null
        schedule: 'DATED' | 'CONDITIONAL'
        paid: string
        balance: string
        overpaid: boolean
        settled: boolean
        lastDate: string | null
        overdueDays: number | null
        ageBand: string | null
        settledDeltaDays: number | null
        overdueBalance: string
    })[]
}
export type ReceiptInput = {
    installmentId: number
    amount: string
    receivedDate: string
    requestKey: string
}
export interface HeadquartersReceipt {
    id: number
    installmentId: number
    amount: string
    receivedDate: string
    operator: string
    status: 'EFFECTIVE' | 'PENDING' | 'RETURNED' | 'SUPERSEDED'
    replacesId: number | null
    reason: string | null
    reviewComment: string | null
}
export interface HeadquartersReceiptReview {
    id: number
    amount: string
    receivedDate: string
    reason: string
    projectName: string
    installmentName: string
    operator: string
    previous: { amount: string; receivedDate: string }
}
