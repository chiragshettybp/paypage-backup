import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  Plus,
} from 'lucide-react'
import {
  Button,
  Label,
  ListBox,
  ListBoxItem,
  Select,
  SelectIndicator,
  SelectPopover,
  SelectTrigger,
  SelectValue,
  toast,
} from '@heroui/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  adminCreateSupportCategory,
  adminCreateSupportFaq,
  adminCreateSupportMacro,
  adminCreateSupportQuestion,
  adminFetchAllSupportMacros,
  adminFetchSupportCategories,
  adminFetchSupportFaq,
  adminFetchSupportQuestions,
  adminFetchSupportSettings,
  adminUpdateSupportCategory,
  adminUpdateSupportFaq,
  adminUpdateSupportMacro,
  adminUpdateSupportQuestion,
  adminUpdateSupportSettings,
} from '../../../admin/lib/api'
import type {
  SupportCategory,
  SupportFaqArticle,
  SupportMacro,
  SupportPriority,
  SupportSettings,
  SupportSuggestedQuestion,
} from '../../../../lib/types'
import { useAuth } from '../../../../hooks/useAuth'
import { logSupportError } from '../../../../hooks/useSupportTickets'
import { errorMessage } from '../../../../lib/validators'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { Card } from '../../../../components/ui/Card'
import { FormField } from '../../../../components/ui/FormField'
import { TextareaField } from '../../../../components/ui/TextareaField'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { InlineLoader, ListSkeleton } from '../../../../components/ui/LoadingState'

type Tab = 'categories' | 'questions' | 'macros' | 'faq' | 'settings'

const TABS: { id: Tab; label: string }[] = [
  { id: 'categories', label: 'Categories' },
  { id: 'questions', label: 'Suggested questions' },
  { id: 'macros', label: 'Saved replies' },
  { id: 'faq', label: 'FAQ' },
  { id: 'settings', label: 'Settings' },
]

const PRIORITY_OPTIONS: { id: SupportPriority; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'normal', label: 'Normal' },
  { id: 'high', label: 'High' },
  { id: 'urgent', label: 'Urgent' },
]

function invalidateSupportConfig(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ['admin', 'support'] })
}

function SectionCard({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card padding="lg">
      <div className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">{title}</h2>
          {hint ? <p className="text-sm leading-5 text-muted">{hint}</p> : null}
        </div>
        {children}
      </div>
    </Card>
  )
}

function CategoriesTab() {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editOrder, setEditOrder] = useState('0')

  const categoriesQuery = useQuery({
    queryKey: ['admin', 'support', 'categories'],
    queryFn: adminFetchSupportCategories,
  })

  useEffect(() => {
    if (categoriesQuery.isError) logSupportError('adminFetchSupportCategories', categoriesQuery.error)
  }, [categoriesQuery.isError, categoriesQuery.error])

  const createMutation = useMutation({
    mutationFn: () =>
      adminCreateSupportCategory({
        name: name.trim(),
        description: description.trim() || null,
        display_order: (categoriesQuery.data ?? []).length + 1,
      }),
    onSuccess: () => {
      setName('')
      setDescription('')
      toast.success('Category created')
      invalidateSupportConfig(queryClient)
    },
    onError: (error: unknown) => {
      logSupportError('adminCreateSupportCategory', error)
      toast.danger(errorMessage(error) || 'Failed to create the category.')
    },
  })

  const updateMutation = useMutation({
    mutationFn: (input: { id: string; updates: Parameters<typeof adminUpdateSupportCategory>[1] }) =>
      adminUpdateSupportCategory(input.id, input.updates),
    onSuccess: () => {
      setEditingId(null)
      toast.success('Category saved')
      invalidateSupportConfig(queryClient)
    },
    onError: (error: unknown) => {
      logSupportError('adminUpdateSupportCategory', error)
      toast.danger(errorMessage(error) || 'Failed to save the category.')
    },
  })

  const categories: SupportCategory[] = categoriesQuery.data ?? []

  if (categoriesQuery.isLoading) return <ListSkeleton rows={4} />
  if (categoriesQuery.isError) {
    return (
      <ErrorState
        title="We couldn’t load categories"
        description="Try again."
        isRetrying={categoriesQuery.isFetching}
        onRetry={() => void categoriesQuery.refetch()}
      />
    )
  }

  return (
    <div className="space-y-4">
      <SectionCard title="New category" hint="Creators only see active categories in the ticket form.">
        <FormField label="Name" value={name} onChange={setName} placeholder="Billing & payments" required maxLength={80} />
        <FormField label="Description" value={description} onChange={setDescription} placeholder="What this category covers" maxLength={200} />
        <Button
          variant="primary"
          size="md"
          className="min-h-11"
          isDisabled={name.trim().length < 2 || createMutation.isPending}
          isPending={createMutation.isPending}
          onPress={() => createMutation.mutate()}
        >
          <Plus className="size-4" aria-hidden="true" />
          Create category
        </Button>
      </SectionCard>

      <SectionCard title={`${categories.length} ${categories.length === 1 ? 'category' : 'categories'}`}>
        {categories.length === 0 ? (
          <EmptyState title="No categories" description="Create the first one above." />
        ) : (
          <ul className="space-y-2" aria-label="Support categories">
            {categories.map((category) => (
              <li key={category.id} className="rounded-xl border border-border px-4 py-3">
                {editingId === category.id ? (
                  <div className="space-y-3">
                    <FormField label="Name" value={editName} onChange={setEditName} required maxLength={80} />
                    <FormField label="Description" value={editDescription} onChange={setEditDescription} maxLength={200} />
                    <FormField label="Display order" value={editOrder} onChange={setEditOrder} type="text" inputMode="numeric" />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        className="min-h-10"
                        isDisabled={editName.trim().length < 2 || updateMutation.isPending}
                        isPending={updateMutation.isPending}
                        onPress={() =>
                          updateMutation.mutate({
                            id: category.id,
                            updates: {
                              name: editName.trim(),
                              description: editDescription.trim() || null,
                              display_order: Number(editOrder) || 0,
                            },
                          })
                        }
                      >
                        Save
                      </Button>
                      <Button variant="ghost" size="sm" className="min-h-10" onPress={() => setEditingId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">
                        {category.name}{' '}
                        {!category.is_active ? (
                          <span className="font-normal text-muted">(archived)</span>
                        ) : null}
                      </p>
                      {category.description ? (
                        <p className="mt-0.5 text-xs text-muted">{category.description}</p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="min-h-10"
                        onPress={() => {
                          setEditingId(category.id)
                          setEditName(category.name)
                          setEditDescription(category.description ?? '')
                          setEditOrder(String(category.display_order ?? 0))
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="min-h-10"
                        isDisabled={updateMutation.isPending}
                        onPress={() =>
                          updateMutation.mutate({ id: category.id, updates: { is_active: !category.is_active } })
                        }
                      >
                        {category.is_active ? 'Archive' : 'Restore'}
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  )
}

function QuestionsTab() {
  const queryClient = useQueryClient()
  const [categoryId, setCategoryId] = useState<string>('')
  const [question, setQuestion] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editQuestion, setEditQuestion] = useState('')
  const [editSubject, setEditSubject] = useState('')
  const [editMessage, setEditMessage] = useState('')

  const categoriesQuery = useQuery({
    queryKey: ['admin', 'support', 'categories'],
    queryFn: adminFetchSupportCategories,
  })
  const questionsQuery = useQuery({
    queryKey: ['admin', 'support', 'questions'],
    queryFn: () => adminFetchSupportQuestions(),
  })

  const categories: SupportCategory[] = categoriesQuery.data ?? []
  const all: SupportSuggestedQuestion[] = questionsQuery.data ?? []
  const visible = categoryId ? all.filter((q) => q.category_id === categoryId) : all
  const activeCategory = categoryId || categories[0]?.id || ''

  const createMutation = useMutation({
    mutationFn: () =>
      adminCreateSupportQuestion({
        category_id: activeCategory,
        question: question.trim(),
        suggested_subject: subject.trim() || null,
        suggested_message: message.trim() || null,
        display_order: all.length + 1,
      }),
    onSuccess: () => {
      setQuestion('')
      setSubject('')
      setMessage('')
      toast.success('Suggested question created')
      invalidateSupportConfig(queryClient)
    },
    onError: (error: unknown) => {
      logSupportError('adminCreateSupportQuestion', error)
      toast.danger(errorMessage(error) || 'Failed to create the question.')
    },
  })

  const updateMutation = useMutation({
    mutationFn: (input: { id: string; updates: Parameters<typeof adminUpdateSupportQuestion>[1] }) =>
      adminUpdateSupportQuestion(input.id, input.updates),
    onSuccess: () => {
      setEditingId(null)
      toast.success('Question saved')
      invalidateSupportConfig(queryClient)
    },
    onError: (error: unknown) => {
      logSupportError('adminUpdateSupportQuestion', error)
      toast.danger(errorMessage(error) || 'Failed to save the question.')
    },
  })

  if (questionsQuery.isLoading || categoriesQuery.isLoading) return <ListSkeleton rows={4} />
  if (questionsQuery.isError) {
    return (
      <ErrorState
        title="We couldn’t load suggested questions"
        description="Try again."
        isRetrying={questionsQuery.isFetching}
        onRetry={() => void questionsQuery.refetch()}
      />
    )
  }

  return (
    <div className="space-y-4">
      <SectionCard title="New suggested question" hint="Shown in the ticket form when the creator picks the matching category.">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="support-question-category" className="text-sm font-medium leading-5 text-foreground">
            Category
          </Label>
          <Select
            aria-label="Question category"
            placeholder="Pick a category"
            selectedKey={activeCategory || null}
            onSelectionChange={(key) => setCategoryId(key == null ? '' : String(key))}
            className="w-full max-w-full"
          >
            <SelectTrigger id="support-question-category">
              <SelectValue />
              <SelectIndicator />
            </SelectTrigger>
            <SelectPopover>
              <ListBox>
                {categories.map((category) => (
                  <ListBoxItem key={category.id} id={category.id} textValue={category.name}>
                    {category.name}
                  </ListBoxItem>
                ))}
              </ListBox>
            </SelectPopover>
          </Select>
        </div>
        <FormField label="Question" value={question} onChange={setQuestion} placeholder="Where is my payout?" required maxLength={200} />
        <FormField label="Prefilled subject (optional)" value={subject} onChange={setSubject} maxLength={120} />
        <TextareaField label="Prefilled message (optional)" value={message} onChange={setMessage} rows={3} />
        <Button
          variant="primary"
          size="md"
          className="min-h-11"
          isDisabled={question.trim().length < 3 || !activeCategory || createMutation.isPending}
          isPending={createMutation.isPending}
          onPress={() => createMutation.mutate()}
        >
          <Plus className="size-4" aria-hidden="true" />
          Create question
        </Button>
      </SectionCard>

      <SectionCard title="Questions">
        {categories.length > 1 ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="support-question-filter" className="text-sm font-medium leading-5 text-foreground">
              Filter by category
            </Label>
            <Select
              aria-label="Filter questions by category"
              placeholder="All categories"
              selectedKey={categoryId || null}
              onSelectionChange={(key) => setCategoryId(key == null ? '' : String(key))}
              className="w-full max-w-full"
            >
              <SelectTrigger id="support-question-filter">
                <SelectValue />
                <SelectIndicator />
              </SelectTrigger>
              <SelectPopover>
                <ListBox>
                  {categories.map((category) => (
                    <ListBoxItem key={category.id} id={category.id} textValue={category.name}>
                      {category.name}
                    </ListBoxItem>
                  ))}
                </ListBox>
              </SelectPopover>
            </Select>
          </div>
        ) : null}
        {visible.length === 0 ? (
          <EmptyState title="No questions" description="Create the first one above." />
        ) : (
          <ul className="space-y-2" aria-label="Suggested questions">
            {visible.map((item) => (
              <li key={item.id} className="rounded-xl border border-border px-4 py-3">
                {editingId === item.id ? (
                  <div className="space-y-3">
                    <FormField label="Question" value={editQuestion} onChange={setEditQuestion} required maxLength={200} />
                    <FormField label="Prefilled subject" value={editSubject} onChange={setEditSubject} maxLength={120} />
                    <TextareaField label="Prefilled message" value={editMessage} onChange={setEditMessage} rows={3} />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        className="min-h-10"
                        isDisabled={editQuestion.trim().length < 3 || updateMutation.isPending}
                        isPending={updateMutation.isPending}
                        onPress={() =>
                          updateMutation.mutate({
                            id: item.id,
                            updates: {
                              question: editQuestion.trim(),
                              suggested_subject: editSubject.trim() || null,
                              suggested_message: editMessage.trim() || null,
                            },
                          })
                        }
                      >
                        Save
                      </Button>
                      <Button variant="ghost" size="sm" className="min-h-10" onPress={() => setEditingId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">
                        {item.question} {!item.is_active ? <span className="font-normal text-muted">(inactive)</span> : null}
                      </p>
                      {item.suggested_subject ? (
                        <p className="mt-0.5 text-xs text-muted">Subject: {item.suggested_subject}</p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="min-h-10"
                        onPress={() => {
                          setEditingId(item.id)
                          setEditQuestion(item.question)
                          setEditSubject(item.suggested_subject ?? '')
                          setEditMessage(item.suggested_message ?? '')
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="min-h-10"
                        isDisabled={updateMutation.isPending}
                        onPress={() => updateMutation.mutate({ id: item.id, updates: { is_active: !item.is_active } })}
                      >
                        {item.is_active ? 'Deactivate' : 'Activate'}
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  )
}

function MacrosTab() {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [content, setContent] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editContent, setEditContent] = useState('')

  const macrosQuery = useQuery({
    queryKey: ['admin', 'support', 'macros-all'],
    queryFn: adminFetchAllSupportMacros,
  })

  useEffect(() => {
    if (macrosQuery.isError) logSupportError('adminFetchAllSupportMacros', macrosQuery.error)
  }, [macrosQuery.isError, macrosQuery.error])

  const createMutation = useMutation({
    mutationFn: () =>
      adminCreateSupportMacro({
        name: name.trim(),
        content: content.trim(),
        display_order: (macrosQuery.data ?? []).length + 1,
      }),
    onSuccess: () => {
      setName('')
      setContent('')
      toast.success('Saved reply created')
      invalidateSupportConfig(queryClient)
    },
    onError: (error: unknown) => {
      logSupportError('adminCreateSupportMacro', error)
      toast.danger(errorMessage(error) || 'Failed to create the reply.')
    },
  })

  const updateMutation = useMutation({
    mutationFn: (input: { id: string; updates: Parameters<typeof adminUpdateSupportMacro>[1] }) =>
      adminUpdateSupportMacro(input.id, input.updates),
    onSuccess: () => {
      setEditingId(null)
      toast.success('Saved reply updated')
      invalidateSupportConfig(queryClient)
    },
    onError: (error: unknown) => {
      logSupportError('adminUpdateSupportMacro', error)
      toast.danger(errorMessage(error) || 'Failed to save the reply.')
    },
  })

  const macros: SupportMacro[] = macrosQuery.data ?? []

  if (macrosQuery.isLoading) return <ListSkeleton rows={4} />
  if (macrosQuery.isError) {
    return (
      <ErrorState
        title="We couldn’t load saved replies"
        description="Try again."
        isRetrying={macrosQuery.isFetching}
        onRetry={() => void macrosQuery.refetch()}
      />
    )
  }

  return (
    <div className="space-y-4">
      <SectionCard
        title="New saved reply"
        hint="Use {{ticket_number}}, {{subject}} and {{creator_name}} — they resolve against the open ticket when inserted."
      >
        <FormField label="Name" value={name} onChange={setName} placeholder="Payout delay holding reply" required maxLength={80} />
        <TextareaField label="Content" value={content} onChange={setContent} placeholder="Hi {{creator_name}}, thanks for…" rows={4} />
        <Button
          variant="primary"
          size="md"
          className="min-h-11"
          isDisabled={name.trim().length < 2 || content.trim().length < 3 || createMutation.isPending}
          isPending={createMutation.isPending}
          onPress={() => createMutation.mutate()}
        >
          <Plus className="size-4" aria-hidden="true" />
          Create reply
        </Button>
      </SectionCard>

      <SectionCard title={`${macros.length} ${macros.length === 1 ? 'reply' : 'replies'}`}>
        {macros.length === 0 ? (
          <EmptyState title="No saved replies" description="Create the first one above." />
        ) : (
          <ul className="space-y-2" aria-label="Saved replies">
            {macros.map((macro) => (
              <li key={macro.id} className="rounded-xl border border-border px-4 py-3">
                {editingId === macro.id ? (
                  <div className="space-y-3">
                    <FormField label="Name" value={editName} onChange={setEditName} required maxLength={80} />
                    <TextareaField label="Content" value={editContent} onChange={setEditContent} rows={4} />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        className="min-h-10"
                        isDisabled={editName.trim().length < 2 || editContent.trim().length < 3 || updateMutation.isPending}
                        isPending={updateMutation.isPending}
                        onPress={() =>
                          updateMutation.mutate({
                            id: macro.id,
                            updates: { name: editName.trim(), content: editContent.trim() },
                          })
                        }
                      >
                        Save
                      </Button>
                      <Button variant="ghost" size="sm" className="min-h-10" onPress={() => setEditingId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">
                        {macro.name} {!macro.is_active ? <span className="font-normal text-muted">(inactive)</span> : null}
                      </p>
                      <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap text-xs text-muted">{macro.content}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="min-h-10"
                        onPress={() => {
                          setEditingId(macro.id)
                          setEditName(macro.name)
                          setEditContent(macro.content)
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="min-h-10"
                        isDisabled={updateMutation.isPending}
                        onPress={() => updateMutation.mutate({ id: macro.id, updates: { is_active: !macro.is_active } })}
                      >
                        {macro.is_active ? 'Deactivate' : 'Activate'}
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  )
}

function FaqTab() {
  const queryClient = useQueryClient()
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editQuestion, setEditQuestion] = useState('')
  const [editAnswer, setEditAnswer] = useState('')

  const faqQuery = useQuery({
    queryKey: ['admin', 'support', 'faq-all'],
    queryFn: adminFetchSupportFaq,
  })

  useEffect(() => {
    if (faqQuery.isError) logSupportError('adminFetchSupportFaq', faqQuery.error)
  }, [faqQuery.isError, faqQuery.error])

  const createMutation = useMutation({
    mutationFn: () =>
      adminCreateSupportFaq({
        question: question.trim(),
        answer: answer.trim(),
        is_published: false,
        display_order: (faqQuery.data ?? []).length + 1,
      }),
    onSuccess: () => {
      setQuestion('')
      setAnswer('')
      toast.success('FAQ draft created (unpublished)')
      invalidateSupportConfig(queryClient)
    },
    onError: (error: unknown) => {
      logSupportError('adminCreateSupportFaq', error)
      toast.danger(errorMessage(error) || 'Failed to create the article.')
    },
  })

  const updateMutation = useMutation({
    mutationFn: (input: { id: string; updates: Parameters<typeof adminUpdateSupportFaq>[1] }) =>
      adminUpdateSupportFaq(input.id, input.updates),
    onSuccess: () => {
      setEditingId(null)
      toast.success('FAQ saved')
      invalidateSupportConfig(queryClient)
    },
    onError: (error: unknown) => {
      logSupportError('adminUpdateSupportFaq', error)
      toast.danger(errorMessage(error) || 'Failed to save the article.')
    },
  })

  const articles: SupportFaqArticle[] = faqQuery.data ?? []

  if (faqQuery.isLoading) return <ListSkeleton rows={4} />
  if (faqQuery.isError) {
    return (
      <ErrorState
        title="We couldn’t load FAQ articles"
        description="Try again."
        isRetrying={faqQuery.isFetching}
        onRetry={() => void faqQuery.refetch()}
      />
    )
  }

  return (
    <div className="space-y-4">
      <SectionCard title="New FAQ article" hint="New articles start unpublished. Only published articles appear in the creator panel.">
        <FormField label="Question" value={question} onChange={setQuestion} required maxLength={200} />
        <TextareaField label="Answer" value={answer} onChange={setAnswer} rows={4} />
        <Button
          variant="primary"
          size="md"
          className="min-h-11"
          isDisabled={question.trim().length < 3 || answer.trim().length < 3 || createMutation.isPending}
          isPending={createMutation.isPending}
          onPress={() => createMutation.mutate()}
        >
          <Plus className="size-4" aria-hidden="true" />
          Create draft
        </Button>
      </SectionCard>

      <SectionCard title={`${articles.length} ${articles.length === 1 ? 'article' : 'articles'}`}>
        {articles.length === 0 ? (
          <EmptyState title="No articles" description="Create the first one above." />
        ) : (
          <ul className="space-y-2" aria-label="FAQ articles">
            {articles.map((article) => (
              <li key={article.id} className="rounded-xl border border-border px-4 py-3">
                {editingId === article.id ? (
                  <div className="space-y-3">
                    <FormField label="Question" value={editQuestion} onChange={setEditQuestion} required maxLength={200} />
                    <TextareaField label="Answer" value={editAnswer} onChange={setEditAnswer} rows={4} />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        className="min-h-10"
                        isDisabled={editQuestion.trim().length < 3 || editAnswer.trim().length < 3 || updateMutation.isPending}
                        isPending={updateMutation.isPending}
                        onPress={() =>
                          updateMutation.mutate({
                            id: article.id,
                            updates: { question: editQuestion.trim(), answer: editAnswer.trim() },
                          })
                        }
                      >
                        Save
                      </Button>
                      <Button variant="ghost" size="sm" className="min-h-10" onPress={() => setEditingId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">
                        {article.question}{' '}
                        <span className="font-normal text-muted">
                          ({article.is_published ? 'published' : 'draft'})
                        </span>
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-muted">{article.answer}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="min-h-10"
                        onPress={() => {
                          setEditingId(article.id)
                          setEditQuestion(article.question)
                          setEditAnswer(article.answer)
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="min-h-10"
                        isDisabled={updateMutation.isPending}
                        onPress={() =>
                          updateMutation.mutate({ id: article.id, updates: { is_published: !article.is_published } })
                        }
                      >
                        {article.is_published ? 'Unpublish' : 'Publish'}
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  )
}

function SettingsTab() {
  const queryClient = useQueryClient()
  const settingsQuery = useQuery({
    queryKey: ['admin', 'support', 'settings'],
    queryFn: adminFetchSupportSettings,
  })

  const [allowNew, setAllowNew] = useState<'yes' | 'no'>('yes')
  const [defaultPriority, setDefaultPriority] = useState<SupportPriority>('normal')
  const [maxMb, setMaxMb] = useState('10')
  const [allowedTypes, setAllowedTypes] = useState('')
  const [canReopen, setCanReopen] = useState<'yes' | 'no'>('yes')
  const [autoCloseDays, setAutoCloseDays] = useState('14')
  const [hydrated, setHydrated] = useState(false)

  const settings: SupportSettings | undefined = settingsQuery.data

  useEffect(() => {
    if (settings && !hydrated) {
      setAllowNew(settings.allow_new_tickets ? 'yes' : 'no')
      setDefaultPriority(settings.default_priority)
      setMaxMb(String(settings.attachment_max_size_mb))
      setAllowedTypes(settings.attachment_allowed_types.join(', '))
      setCanReopen(settings.creator_can_reopen ? 'yes' : 'no')
      setAutoCloseDays(String(settings.auto_close_resolved_days))
      setHydrated(true)
    }
  }, [settings, hydrated])

  const saveMutation = useMutation({
    mutationFn: () =>
      adminUpdateSupportSettings({
        allow_new_tickets: allowNew === 'yes',
        default_priority: defaultPriority,
        attachment_max_size_mb: Math.max(1, Math.min(100, Number(maxMb) || 10)),
        attachment_allowed_types: allowedTypes
          .split(',')
          .map((t) => t.trim())
          .filter((t) => t.length > 0),
        creator_can_reopen: canReopen === 'yes',
        auto_close_resolved_days: Math.max(0, Number(autoCloseDays) || 0),
      }),
    onSuccess: () => {
      toast.success('Support settings saved')
      void queryClient.invalidateQueries({ queryKey: ['admin', 'support', 'settings'] })
    },
    onError: (error: unknown) => {
      logSupportError('adminUpdateSupportSettings', error)
      toast.danger(errorMessage(error) || 'Failed to save settings.')
    },
  })

  if (settingsQuery.isLoading) return <ListSkeleton rows={4} />
  if (settingsQuery.isError || !settings) {
    return (
      <ErrorState
        title="We couldn’t load support settings"
        description="Try again."
        isRetrying={settingsQuery.isFetching}
        onRetry={() => void settingsQuery.refetch()}
      />
    )
  }

  return (
    <SectionCard
      title="Support settings"
      hint="Enforced by the ticket form (new tickets, defaults) and the server (attachment limits, reopen policy)."
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="support-settings-allow" className="text-sm font-medium leading-5 text-foreground">
          New tickets
        </Label>
        <Select
          aria-label="Allow new tickets"
          selectedKey={allowNew}
          onSelectionChange={(key) => setAllowNew((key as 'yes' | 'no') ?? 'yes')}
          className="w-56 max-w-full"
        >
          <SelectTrigger id="support-settings-allow">
            <SelectValue />
            <SelectIndicator />
          </SelectTrigger>
          <SelectPopover>
            <ListBox>
              <ListBoxItem id="yes" textValue="Allowed">Allowed</ListBoxItem>
              <ListBoxItem id="no" textValue="Paused">Paused</ListBoxItem>
            </ListBox>
          </SelectPopover>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="support-settings-priority" className="text-sm font-medium leading-5 text-foreground">
          Default priority for new tickets
        </Label>
        <Select
          aria-label="Default priority"
          selectedKey={defaultPriority}
          onSelectionChange={(key) => setDefaultPriority((key as SupportPriority) ?? 'normal')}
          className="w-56 max-w-full"
        >
          <SelectTrigger id="support-settings-priority">
            <SelectValue />
            <SelectIndicator />
          </SelectTrigger>
          <SelectPopover>
            <ListBox>
              {PRIORITY_OPTIONS.map((option) => (
                <ListBoxItem key={option.id} id={option.id} textValue={option.label}>
                  {option.label}
                </ListBoxItem>
              ))}
            </ListBox>
          </SelectPopover>
        </Select>
      </div>
      <FormField
        id="support-settings-max-mb"
        label="Attachment size limit (MB)"
        value={maxMb}
        onChange={setMaxMb}
        type="text"
        inputMode="numeric"
        description="1–100 MB. Enforced server-side on every attachment row."
      />
      <FormField
        id="support-settings-types"
        label="Allowed attachment types (comma-separated MIME types)"
        value={allowedTypes}
        onChange={setAllowedTypes}
        description="Enforced server-side on every attachment row."
      />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="support-settings-reopen" className="text-sm font-medium leading-5 text-foreground">
          Creators can reopen resolved tickets by replying
        </Label>
        <Select
          aria-label="Creators can reopen resolved tickets"
          selectedKey={canReopen}
          onSelectionChange={(key) => setCanReopen((key as 'yes' | 'no') ?? 'yes')}
          className="w-56 max-w-full"
        >
          <SelectTrigger id="support-settings-reopen">
            <SelectValue />
            <SelectIndicator />
          </SelectTrigger>
          <SelectPopover>
            <ListBox>
              <ListBoxItem id="yes" textValue="Yes">Yes</ListBoxItem>
              <ListBoxItem id="no" textValue="No">No</ListBoxItem>
            </ListBox>
          </SelectPopover>
        </Select>
      </div>
      <FormField
        id="support-settings-autoclose"
        label="Auto-close resolved tickets after (days, 0 disables)"
        value={autoCloseDays}
        onChange={setAutoCloseDays}
        type="text"
        inputMode="numeric"
        description="Stored for the scheduled closer. No background job runs yet — resolved tickets stay resolved until then."
      />
      <div>
        <Button
          variant="primary"
          size="md"
          className="min-h-11"
          isDisabled={saveMutation.isPending}
          isPending={saveMutation.isPending}
          onPress={() => saveMutation.mutate()}
        >
          Save settings
        </Button>
        {saveMutation.isPending ? (
          <p className="mt-2 flex items-center gap-2 text-xs text-muted" role="status">
            <InlineLoader />
            Saving…
          </p>
        ) : null}
      </div>
    </SectionCard>
  )
}

export function SupportConfigPage() {
  const { user } = useAuth()
  const [tab, setTab] = useState<Tab>('categories')

  if (!user) return <ListSkeleton rows={4} />

  return (
    <div className="space-y-6">
      <Link
        to="/admin?view=support"
        className="inline-flex items-center gap-2 text-sm leading-5 text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to support inbox
      </Link>

      <PageHeader
        title="Support configuration"
        description="Categories, suggested questions, saved replies, FAQ and ticket policy. Changes apply to the creator panel immediately."
      />

      <div className="flex flex-wrap gap-2" role="group" aria-label="Support configuration sections">
        {TABS.map((option) => (
          <Button
            key={option.id}
            aria-pressed={tab === option.id}
            variant={tab === option.id ? 'primary' : 'secondary'}
            size="sm"
            className="min-h-10"
            onPress={() => setTab(option.id)}
          >
            {option.label}
          </Button>
        ))}
      </div>

      <div>
        {tab === 'categories' ? <CategoriesTab /> : null}
        {tab === 'questions' ? <QuestionsTab /> : null}
        {tab === 'macros' ? <MacrosTab /> : null}
        {tab === 'faq' ? <FaqTab /> : null}
        {tab === 'settings' ? <SettingsTab /> : null}
      </div>
    </div>
  )
}
