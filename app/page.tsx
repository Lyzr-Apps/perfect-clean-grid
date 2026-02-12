'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { callAIAgent, extractText } from '@/lib/aiAgent'
import type { AIAgentResponse } from '@/lib/aiAgent'
import { useRAGKnowledgeBase } from '@/lib/ragKnowledgeBase'
import type { RAGDocument } from '@/lib/ragKnowledgeBase'
import { copyToClipboard } from '@/lib/clipboard'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { FiUpload, FiFile, FiTrash2, FiCopy, FiDownload, FiRefreshCw, FiCheck, FiAlertCircle, FiFileText, FiTarget, FiZap, FiChevronRight } from 'react-icons/fi'

const AGENT_ID = '698d823421631ec0bb792ec7'
const RAG_ID = '698d821d1c6ae5113485c9d5'

// ---- Types ----

interface PitchData {
  pitchTitle: string
  targetAudience: string
  pitchStyle: string
  salesPitch: string
  keySellingPoints: string
  callToAction: string
  summary: string
  rawText?: boolean
}

// ---- Sample Data ----

const SAMPLE_PITCH: PitchData = {
  pitchTitle: 'CloudVault Enterprise: Secure Data Management for the Modern Enterprise',
  targetAudience: 'Enterprise IT Managers and CTOs',
  pitchStyle: 'Professional',
  salesPitch: `## Transform Your Data Infrastructure with CloudVault Enterprise

In today's rapidly evolving digital landscape, **data security and accessibility** are not just features -- they are strategic imperatives. CloudVault Enterprise delivers a comprehensive, enterprise-grade data management platform designed specifically for organizations that refuse to compromise.

### Why Leading Enterprises Choose CloudVault

- **Military-Grade Encryption**: AES-256 encryption at rest and in transit, ensuring your sensitive data remains protected against the most sophisticated threats
- **99.99% Uptime Guarantee**: Our globally distributed infrastructure ensures your teams have uninterrupted access to critical data, anywhere in the world
- **Seamless Integration**: Native connectors for over 200 enterprise applications including Salesforce, SAP, and Microsoft 365
- **Intelligent Compliance**: Automated GDPR, HIPAA, and SOC 2 compliance monitoring with real-time alerts and audit trails

### The CloudVault Advantage

Unlike legacy solutions that force you to choose between security and usability, CloudVault Enterprise delivers both. Our intuitive dashboard puts complete control at your fingertips while our AI-powered threat detection works silently in the background.

**Reduce your data management costs by up to 40%** while strengthening your security posture. Join over 2,500 enterprises that have already made the switch.`,
  keySellingPoints: '1. Military-Grade AES-256 Encryption\n2. 99.99% Uptime SLA\n3. 200+ Enterprise Integrations\n4. Automated Compliance Monitoring\n5. 40% Cost Reduction vs Legacy Solutions',
  callToAction: 'Schedule a personalized demo today and discover how CloudVault Enterprise can transform your data management strategy. Contact our enterprise sales team at enterprise@cloudvault.io or call 1-800-VAULT-01.',
  summary: 'Generated a professional sales pitch for CloudVault Enterprise targeting IT managers and CTOs, highlighting security, reliability, integration capabilities, and cost savings.',
}

const SAMPLE_DOCUMENTS: RAGDocument[] = [
  { fileName: 'CloudVault_Product_Specs.pdf', fileType: 'pdf', status: 'active', uploadedAt: '2024-06-10T14:30:00Z' },
  { fileName: 'Enterprise_Features_Overview.docx', fileType: 'docx', status: 'active', uploadedAt: '2024-06-11T09:15:00Z' },
  { fileName: 'Pricing_Comparison.txt', fileType: 'txt', status: 'active', uploadedAt: '2024-06-12T16:45:00Z' },
]

// ---- Helpers ----

function parsePitchResponse(aiResponse: AIAgentResponse): PitchData | { error: string } {
  if (!aiResponse?.success) {
    return { error: aiResponse?.error || 'Failed to generate pitch' }
  }

  const result = aiResponse?.response?.result
  if (!result) {
    return { error: 'No result in response' }
  }

  if (result?.data && typeof result.data === 'object') {
    return {
      pitchTitle: result.data?.pitch_title || '',
      targetAudience: result.data?.target_audience || '',
      pitchStyle: result.data?.pitch_style || '',
      salesPitch: result.data?.sales_pitch || '',
      keySellingPoints: result.data?.key_selling_points || '',
      callToAction: result.data?.call_to_action || '',
      summary: result?.summary || '',
    }
  }

  const text = result?.response || result?.summary || result?.message ||
    (typeof result === 'string' ? result : '') ||
    extractText(aiResponse.response)

  return { salesPitch: text || 'No pitch content was generated.', rawText: true, pitchTitle: '', targetAudience: '', pitchStyle: '', keySellingPoints: '', callToAction: '', summary: '' }
}

function getFileIcon(fileType: string) {
  switch (fileType) {
    case 'pdf':
      return <span className="text-red-600 font-semibold text-xs">PDF</span>
    case 'docx':
      return <span className="text-blue-600 font-semibold text-xs">DOC</span>
    case 'txt':
      return <span className="text-muted-foreground font-semibold text-xs">TXT</span>
    default:
      return <FiFile className="w-4 h-4" />
  }
}

function formatDate(dateStr?: string): string {
  if (!dateStr) return ''
  try {
    const d = new Date(dateStr)
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  } catch {
    return ''
  }
}

// ---- Markdown Renderer ----

function MarkdownRenderer({ content }: { content: string }) {
  if (!content) return null

  const lines = content.split('\n')
  const elements: React.ReactNode[] = []
  let listBuffer: string[] = []
  let keyCounter = 0

  function flushList() {
    if (listBuffer.length > 0) {
      elements.push(
        <ul key={`list-${keyCounter++}`} className="list-disc list-inside space-y-1 mb-4 text-card-foreground/90 leading-relaxed">
          {listBuffer.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      )
      listBuffer = []
    }
  }

  function renderInline(text: string): React.ReactNode {
    const parts: React.ReactNode[] = []
    const regex = /\*\*(.+?)\*\*/g
    let lastIndex = 0
    let match

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push(text.slice(lastIndex, match.index))
      }
      parts.push(<strong key={`b-${match.index}`} className="font-semibold text-foreground">{match[1]}</strong>)
      lastIndex = regex.lastIndex
    }

    if (lastIndex < text.length) {
      parts.push(text.slice(lastIndex))
    }

    return parts.length === 1 ? parts[0] : <>{parts}</>
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const trimmed = line.trim()

    if (trimmed.startsWith('### ')) {
      flushList()
      elements.push(
        <h3 key={`h3-${keyCounter++}`} className="text-lg font-semibold text-foreground mt-5 mb-2 font-serif tracking-wide">{renderInline(trimmed.slice(4))}</h3>
      )
    } else if (trimmed.startsWith('## ')) {
      flushList()
      elements.push(
        <h2 key={`h2-${keyCounter++}`} className="text-xl font-bold text-foreground mt-6 mb-3 font-serif tracking-wide">{renderInline(trimmed.slice(3))}</h2>
      )
    } else if (trimmed.startsWith('# ')) {
      flushList()
      elements.push(
        <h1 key={`h1-${keyCounter++}`} className="text-2xl font-bold text-foreground mt-6 mb-3 font-serif tracking-wide">{renderInline(trimmed.slice(2))}</h1>
      )
    } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      listBuffer.push(trimmed.slice(2))
    } else if (/^\d+\.\s/.test(trimmed)) {
      listBuffer.push(trimmed.replace(/^\d+\.\s/, ''))
    } else if (trimmed === '') {
      flushList()
      // skip empty lines
    } else if (trimmed === '---' || trimmed === '***') {
      flushList()
      elements.push(<Separator key={`sep-${keyCounter++}`} className="my-4" />)
    } else {
      flushList()
      elements.push(
        <p key={`p-${keyCounter++}`} className="mb-3 text-card-foreground/90 leading-relaxed">{renderInline(trimmed)}</p>
      )
    }
  }

  flushList()

  return <div className="space-y-0">{elements}</div>
}

// ---- Loading Skeleton ----

function PitchSkeleton() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="h-7 bg-muted rounded-lg w-3/4" />
      <div className="h-4 bg-muted rounded w-full" />
      <div className="h-4 bg-muted rounded w-5/6" />
      <div className="h-4 bg-muted rounded w-full" />
      <div className="h-4 bg-muted rounded w-2/3" />
      <div className="h-6 bg-muted rounded-lg w-1/2 mt-6" />
      <div className="h-4 bg-muted rounded w-full" />
      <div className="h-4 bg-muted rounded w-4/5" />
      <div className="h-4 bg-muted rounded w-full" />
      <div className="h-4 bg-muted rounded w-3/4" />
      <div className="h-4 bg-muted rounded w-5/6" />
      <div className="h-6 bg-muted rounded-lg w-2/5 mt-6" />
      <div className="h-4 bg-muted rounded w-full" />
      <div className="h-4 bg-muted rounded w-3/4" />
    </div>
  )
}

// ---- Upload Dropzone ----

function UploadDropzone({ onFilesSelected, uploading }: { onFilesSelected: (files: FileList) => void; uploading: boolean }) {
  const [dragOver, setDragOver] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }, [])

  const handleDragIn = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragOver(true)
  }, [])

  const handleDragOut = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragOver(false)
  }, [])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragOver(false)
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      onFilesSelected(e.dataTransfer.files)
    }
  }, [onFilesSelected])

  return (
    <div
      onDragEnter={handleDragIn}
      onDragLeave={handleDragOut}
      onDragOver={handleDrag}
      onDrop={handleDrop}
      onClick={() => !uploading && inputRef.current?.click()}
      className={`relative border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-all duration-300 ${dragOver ? 'border-primary bg-primary/5 scale-[1.01]' : 'border-border/50 hover:border-primary/60 hover:bg-muted/30'} ${uploading ? 'opacity-60 cursor-not-allowed' : ''}`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,.docx,.txt"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onFilesSelected(e.target.files)
            e.target.value = ''
          }
        }}
        disabled={uploading}
      />
      <div className="flex flex-col items-center gap-3">
        {uploading ? (
          <FiRefreshCw className="w-10 h-10 text-primary animate-spin" />
        ) : (
          <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
            <FiUpload className="w-6 h-6 text-primary" />
          </div>
        )}
        <div>
          <p className="font-medium text-foreground">
            {uploading ? 'Uploading and training...' : 'Drop files here or click to browse'}
          </p>
          <p className="text-sm text-muted-foreground mt-1">
            Supports PDF, DOCX, and TXT files
          </p>
        </div>
        <div className="flex items-center gap-2 mt-1">
          <Badge variant="secondary" className="text-xs font-normal">PDF</Badge>
          <Badge variant="secondary" className="text-xs font-normal">DOCX</Badge>
          <Badge variant="secondary" className="text-xs font-normal">TXT</Badge>
        </div>
      </div>
    </div>
  )
}

// ---- Main Page ----

export default function Home() {
  // Document management state
  const { documents, loading: docsLoading, error: docsError, fetchDocuments, uploadDocument, removeDocuments } = useRAGKnowledgeBase()
  const [uploadStatus, setUploadStatus] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const [deletingFile, setDeletingFile] = useState<string | null>(null)

  // Pitch generation state
  const [targetAudience, setTargetAudience] = useState('')
  const [pitchStyle, setPitchStyle] = useState('Professional')
  const [additionalNotes, setAdditionalNotes] = useState('')
  const [generating, setGenerating] = useState(false)
  const [pitchData, setPitchData] = useState<PitchData | null>(null)
  const [pitchError, setPitchError] = useState<string | null>(null)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  // UI state
  const [copied, setCopied] = useState(false)
  const [showSampleData, setShowSampleData] = useState(false)
  const [activeTab, setActiveTab] = useState('pitch')

  // Load documents on mount
  useEffect(() => {
    fetchDocuments(RAG_ID)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Handle file upload
  const handleFilesSelected = useCallback(async (files: FileList) => {
    setUploadStatus(null)
    const fileArray = Array.from(files)
    let successCount = 0
    let failCount = 0

    for (const file of fileArray) {
      const result = await uploadDocument(RAG_ID, file)
      if (result?.success) {
        successCount++
      } else {
        failCount++
      }
    }

    if (failCount > 0 && successCount > 0) {
      setUploadStatus({ message: `${successCount} file(s) uploaded, ${failCount} failed.`, type: 'error' })
    } else if (failCount > 0) {
      setUploadStatus({ message: `Upload failed. Please check file format and try again.`, type: 'error' })
    } else {
      setUploadStatus({ message: `${successCount} file(s) uploaded and trained successfully.`, type: 'success' })
    }

    setTimeout(() => setUploadStatus(null), 5000)
  }, [uploadDocument])

  // Handle document deletion
  const handleDeleteDocument = useCallback(async (fileName: string) => {
    setDeletingFile(fileName)
    await removeDocuments(RAG_ID, [fileName])
    setDeletingFile(null)
  }, [removeDocuments])

  // Generate pitch
  const handleGeneratePitch = useCallback(async () => {
    setGenerating(true)
    setPitchError(null)
    setPitchData(null)
    setActiveAgentId(AGENT_ID)

    const audience = targetAudience.trim() || 'general business audience'
    const style = pitchStyle || 'Professional'
    const notes = additionalNotes.trim()

    let message = `Generate a ${style} sales pitch. Target audience: ${audience}. Analyze the uploaded product documentation and create a compelling, persuasive pitch that highlights key features, benefits, and value propositions.`

    if (notes) {
      message += ` Additional context: ${notes}`
    }

    try {
      const result = await callAIAgent(message, AGENT_ID)
      const parsed = parsePitchResponse(result)

      if ('error' in parsed) {
        setPitchError(parsed.error)
      } else {
        setPitchData(parsed)
      }
    } catch (err) {
      setPitchError(err instanceof Error ? err.message : 'An unexpected error occurred')
    } finally {
      setGenerating(false)
      setActiveAgentId(null)
    }
  }, [targetAudience, pitchStyle, additionalNotes])

  // Copy pitch to clipboard
  const handleCopy = useCallback(async () => {
    if (!pitchData) return
    const displayData = showSampleData && !pitchData.salesPitch ? SAMPLE_PITCH : pitchData

    let text = ''
    if (displayData.pitchTitle) text += displayData.pitchTitle + '\n\n'
    if (displayData.salesPitch) text += displayData.salesPitch + '\n\n'
    if (displayData.keySellingPoints) text += 'Key Selling Points:\n' + displayData.keySellingPoints + '\n\n'
    if (displayData.callToAction) text += 'Call to Action:\n' + displayData.callToAction

    const success = await copyToClipboard(text.trim())
    if (success) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }, [pitchData, showSampleData])

  // Copy sample data
  const handleCopySample = useCallback(async () => {
    let text = ''
    if (SAMPLE_PITCH.pitchTitle) text += SAMPLE_PITCH.pitchTitle + '\n\n'
    if (SAMPLE_PITCH.salesPitch) text += SAMPLE_PITCH.salesPitch + '\n\n'
    if (SAMPLE_PITCH.keySellingPoints) text += 'Key Selling Points:\n' + SAMPLE_PITCH.keySellingPoints + '\n\n'
    if (SAMPLE_PITCH.callToAction) text += 'Call to Action:\n' + SAMPLE_PITCH.callToAction

    const success = await copyToClipboard(text.trim())
    if (success) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }, [])

  // Download pitch as TXT
  const handleDownload = useCallback(() => {
    const displayData = (showSampleData && !pitchData?.salesPitch) ? SAMPLE_PITCH : pitchData
    if (!displayData) return

    let text = ''
    if (displayData.pitchTitle) text += displayData.pitchTitle + '\n\n'
    if (displayData.salesPitch) text += displayData.salesPitch + '\n\n'
    if (displayData.keySellingPoints) text += 'Key Selling Points:\n' + displayData.keySellingPoints + '\n\n'
    if (displayData.callToAction) text += 'Call to Action:\n' + displayData.callToAction

    const blob = new Blob([text.trim()], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `sales-pitch-${(displayData.pitchTitle || 'generated').replace(/[^a-zA-Z0-9]/g, '-').toLowerCase()}.txt`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, [pitchData, showSampleData])

  // Determine what to display
  const displayDocuments = showSampleData ? (Array.isArray(documents) && documents.length > 0 ? documents : SAMPLE_DOCUMENTS) : (Array.isArray(documents) ? documents : [])
  const displayPitch = showSampleData && !pitchData ? SAMPLE_PITCH : pitchData
  const hasPitchContent = displayPitch && (displayPitch.salesPitch || displayPitch.pitchTitle)

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="border-b border-border/30 bg-card/60 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary flex items-center justify-center shadow-sm">
              <FiZap className="w-5 h-5 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl font-bold font-serif tracking-wide text-foreground">Sales Pitch Generator</h1>
              <p className="text-xs text-muted-foreground tracking-wide">AI-powered pitch creation from your product docs</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Label htmlFor="sample-toggle" className="text-sm text-muted-foreground cursor-pointer select-none">Sample Data</Label>
            <Switch
              id="sample-toggle"
              checked={showSampleData}
              onCheckedChange={setShowSampleData}
            />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

          {/* Left Column: Documents and Config */}
          <div className="lg:col-span-4 space-y-6">

            {/* Upload Section */}
            <Card className="shadow-sm border-border/30 bg-card">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-serif tracking-wide flex items-center gap-2">
                  <FiUpload className="w-4 h-4 text-primary" />
                  Product Documentation
                </CardTitle>
                <CardDescription className="text-sm">
                  Upload your product docs to generate targeted sales pitches.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <UploadDropzone
                  onFilesSelected={handleFilesSelected}
                  uploading={docsLoading}
                />

                {/* Upload status message */}
                {uploadStatus && (
                  <div className={`flex items-center gap-2 text-sm p-3 rounded-lg ${uploadStatus.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
                    {uploadStatus.type === 'success' ? (
                      <FiCheck className="w-4 h-4 flex-shrink-0" />
                    ) : (
                      <FiAlertCircle className="w-4 h-4 flex-shrink-0" />
                    )}
                    <span>{uploadStatus.message}</span>
                  </div>
                )}

                {/* Docs error */}
                {docsError && (
                  <div className="flex items-center gap-2 text-sm p-3 rounded-lg bg-red-50 text-red-700 border border-red-200">
                    <FiAlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{docsError}</span>
                  </div>
                )}

                {/* Document List */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-foreground">Uploaded Files</span>
                    <Badge variant="secondary" className="text-xs">{displayDocuments.length} file{displayDocuments.length !== 1 ? 's' : ''}</Badge>
                  </div>

                  {displayDocuments.length === 0 ? (
                    <div className="text-center py-6 text-muted-foreground text-sm">
                      <FiFileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
                      <p>No documents uploaded yet.</p>
                      <p className="text-xs mt-1">Upload product documentation to get started.</p>
                    </div>
                  ) : (
                    <ScrollArea className="max-h-56">
                      <div className="space-y-2">
                        {displayDocuments.map((doc, idx) => (
                          <div
                            key={doc?.fileName || `doc-${idx}`}
                            className="flex items-center justify-between p-3 rounded-lg bg-background border border-border/20 hover:border-border/40 transition-colors group"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div className="w-9 h-9 rounded-md bg-muted flex items-center justify-center flex-shrink-0">
                                {getFileIcon(doc?.fileType || '')}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-foreground truncate">{doc?.fileName || 'Unknown'}</p>
                                <div className="flex items-center gap-2">
                                  {doc?.status && (
                                    <Badge variant={doc.status === 'active' ? 'default' : 'secondary'} className="text-[10px] h-4 px-1.5">
                                      {doc.status}
                                    </Badge>
                                  )}
                                  {doc?.uploadedAt && (
                                    <span className="text-xs text-muted-foreground">{formatDate(doc.uploadedAt)}</span>
                                  )}
                                </div>
                              </div>
                            </div>
                            {!showSampleData && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="opacity-0 group-hover:opacity-100 transition-opacity h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                                onClick={() => doc?.fileName && handleDeleteDocument(doc.fileName)}
                                disabled={deletingFile === doc?.fileName}
                              >
                                {deletingFile === doc?.fileName ? (
                                  <FiRefreshCw className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <FiTrash2 className="w-3.5 h-3.5" />
                                )}
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    </ScrollArea>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Configuration Section */}
            <Card className="shadow-sm border-border/30 bg-card">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-serif tracking-wide flex items-center gap-2">
                  <FiTarget className="w-4 h-4 text-primary" />
                  Pitch Configuration
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="target-audience" className="text-sm font-medium">Target Audience</Label>
                  <Input
                    id="target-audience"
                    placeholder="e.g., Healthcare executives"
                    value={showSampleData && !targetAudience ? 'Enterprise IT Managers and CTOs' : targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value)}
                    className="bg-background border-border/40"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="pitch-style" className="text-sm font-medium">Pitch Style</Label>
                  <Select value={pitchStyle} onValueChange={setPitchStyle}>
                    <SelectTrigger className="bg-background border-border/40">
                      <SelectValue placeholder="Select style" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Professional">Professional</SelectItem>
                      <SelectItem value="Conversational">Conversational</SelectItem>
                      <SelectItem value="Technical">Technical</SelectItem>
                      <SelectItem value="Executive Summary">Executive Summary</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="additional-notes" className="text-sm font-medium">Additional Notes <span className="text-muted-foreground font-normal">(optional)</span></Label>
                  <Textarea
                    id="additional-notes"
                    placeholder="Any specific points, features, or angles you want the pitch to emphasize..."
                    value={additionalNotes}
                    onChange={(e) => setAdditionalNotes(e.target.value)}
                    className="bg-background border-border/40 min-h-[80px] resize-none"
                    rows={3}
                  />
                </div>

                <Button
                  onClick={handleGeneratePitch}
                  disabled={generating}
                  className="w-full bg-primary text-primary-foreground hover:bg-primary/90 font-medium tracking-wide h-11 shadow-sm"
                  size="lg"
                >
                  {generating ? (
                    <>
                      <FiRefreshCw className="w-4 h-4 mr-2 animate-spin" />
                      Generating Pitch...
                    </>
                  ) : (
                    <>
                      <FiZap className="w-4 h-4 mr-2" />
                      Generate Sales Pitch
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>

            {/* Agent Info */}
            <Card className="shadow-sm border-border/30 bg-card">
              <CardContent className="pt-5 pb-4">
                <div className="flex items-center gap-3">
                  <div className="relative flex-shrink-0">
                    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                      <FiZap className="w-4 h-4 text-primary" />
                    </div>
                    <div className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-card ${activeAgentId === AGENT_ID ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground">Sales Pitch Agent</p>
                    <p className="text-xs text-muted-foreground">Generates compelling pitches from product documentation</p>
                  </div>
                  <Badge variant={activeAgentId === AGENT_ID ? 'default' : 'secondary'} className="text-[10px] flex-shrink-0">
                    {activeAgentId === AGENT_ID ? 'Active' : 'Ready'}
                  </Badge>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Pitch Output */}
          <div className="lg:col-span-8">
            <Card className="shadow-sm border-border/30 bg-card min-h-[600px] flex flex-col">
              <CardHeader className="pb-3 flex-shrink-0">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-base font-serif tracking-wide flex items-center gap-2">
                      <FiFileText className="w-4 h-4 text-primary" />
                      Generated Pitch
                    </CardTitle>
                    <CardDescription className="text-sm mt-1">
                      {hasPitchContent
                        ? (displayPitch?.summary || 'Your AI-generated sales pitch is ready below.')
                        : 'Configure your settings and click "Generate Sales Pitch" to create a tailored pitch.'}
                    </CardDescription>
                  </div>

                  {/* Action buttons */}
                  {hasPitchContent && (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={showSampleData && !pitchData ? handleCopySample : handleCopy}
                        className="h-8 text-xs border-border/40"
                      >
                        {copied ? (
                          <>
                            <FiCheck className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <FiCopy className="w-3.5 h-3.5 mr-1" />
                            Copy
                          </>
                        )}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleDownload}
                        className="h-8 text-xs border-border/40"
                      >
                        <FiDownload className="w-3.5 h-3.5 mr-1" />
                        Download
                      </Button>
                      {!showSampleData && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleGeneratePitch}
                          disabled={generating}
                          className="h-8 text-xs border-border/40"
                        >
                          <FiRefreshCw className={`w-3.5 h-3.5 mr-1 ${generating ? 'animate-spin' : ''}`} />
                          Regenerate
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </CardHeader>

              <Separator className="opacity-30" />

              <CardContent className="flex-1 pt-6 pb-4">
                {/* Loading state */}
                {generating && (
                  <PitchSkeleton />
                )}

                {/* Error state */}
                {pitchError && !generating && (
                  <div className="flex flex-col items-center justify-center py-12">
                    <div className="w-14 h-14 rounded-full bg-destructive/10 flex items-center justify-center mb-4">
                      <FiAlertCircle className="w-7 h-7 text-destructive" />
                    </div>
                    <p className="text-sm font-medium text-foreground mb-1">Failed to Generate Pitch</p>
                    <p className="text-sm text-muted-foreground text-center max-w-md">{pitchError}</p>
                    <Button variant="outline" size="sm" onClick={handleGeneratePitch} className="mt-4">
                      <FiRefreshCw className="w-4 h-4 mr-2" />
                      Try Again
                    </Button>
                  </div>
                )}

                {/* Empty state */}
                {!generating && !pitchError && !hasPitchContent && (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <div className="w-20 h-20 rounded-full bg-muted flex items-center justify-center mb-5">
                      <FiFileText className="w-9 h-9 text-muted-foreground/50" />
                    </div>
                    <h3 className="text-lg font-serif font-semibold text-foreground mb-2">No Pitch Generated Yet</h3>
                    <p className="text-sm text-muted-foreground max-w-sm leading-relaxed">
                      Upload your product documentation, configure your target audience and pitch style, then click "Generate Sales Pitch" to create a compelling, AI-crafted pitch.
                    </p>
                    <div className="flex items-center gap-6 mt-8 text-xs text-muted-foreground">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-xs font-semibold text-primary">1</div>
                        <span>Upload docs</span>
                      </div>
                      <FiChevronRight className="w-3 h-3 opacity-40" />
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-xs font-semibold text-primary">2</div>
                        <span>Set audience</span>
                      </div>
                      <FiChevronRight className="w-3 h-3 opacity-40" />
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-xs font-semibold text-primary">3</div>
                        <span>Generate</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Pitch content */}
                {!generating && !pitchError && hasPitchContent && displayPitch && (
                  <ScrollArea className="h-[calc(100vh-360px)] min-h-[400px]">
                    <div className="pr-4 space-y-6">
                      {/* Title and metadata badges */}
                      {displayPitch.pitchTitle && (
                        <div className="mb-4">
                          <h2 className="text-2xl font-bold font-serif tracking-wide text-foreground leading-tight">{displayPitch.pitchTitle}</h2>
                          <div className="flex items-center gap-2 mt-3 flex-wrap">
                            {displayPitch.targetAudience && (
                              <Badge variant="secondary" className="text-xs font-normal">
                                <FiTarget className="w-3 h-3 mr-1" />
                                {displayPitch.targetAudience}
                              </Badge>
                            )}
                            {displayPitch.pitchStyle && (
                              <Badge variant="secondary" className="text-xs font-normal">
                                {displayPitch.pitchStyle}
                              </Badge>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Tabs for structured data */}
                      {!displayPitch.rawText && (displayPitch.keySellingPoints || displayPitch.callToAction) ? (
                        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                          <TabsList className="grid w-full grid-cols-3 bg-muted/50">
                            <TabsTrigger value="pitch" className="text-xs">Full Pitch</TabsTrigger>
                            <TabsTrigger value="selling-points" className="text-xs">Key Points</TabsTrigger>
                            <TabsTrigger value="cta" className="text-xs">Call to Action</TabsTrigger>
                          </TabsList>

                          <TabsContent value="pitch" className="mt-4">
                            <MarkdownRenderer content={displayPitch.salesPitch} />
                          </TabsContent>

                          <TabsContent value="selling-points" className="mt-4">
                            {displayPitch.keySellingPoints ? (
                              <div className="space-y-3">
                                <h3 className="text-lg font-serif font-semibold text-foreground mb-3">Key Selling Points</h3>
                                <MarkdownRenderer content={displayPitch.keySellingPoints} />
                              </div>
                            ) : (
                              <p className="text-sm text-muted-foreground text-center py-8">No key selling points were generated.</p>
                            )}
                          </TabsContent>

                          <TabsContent value="cta" className="mt-4">
                            {displayPitch.callToAction ? (
                              <div className="space-y-3">
                                <h3 className="text-lg font-serif font-semibold text-foreground mb-3">Call to Action</h3>
                                <div className="p-4 rounded-lg bg-primary/5 border border-primary/10">
                                  <MarkdownRenderer content={displayPitch.callToAction} />
                                </div>
                              </div>
                            ) : (
                              <p className="text-sm text-muted-foreground text-center py-8">No call to action was generated.</p>
                            )}
                          </TabsContent>
                        </Tabs>
                      ) : (
                        // Raw text or simple display
                        <MarkdownRenderer content={displayPitch.salesPitch} />
                      )}
                    </div>
                  </ScrollArea>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  )
}
