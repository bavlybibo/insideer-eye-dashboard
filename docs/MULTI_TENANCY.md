# Multi-tenancy

Migration 020 classifies every PostgreSQL base table as global, tenant-, organization- or environment-scoped. Every customer-data table is protected with ENABLE/FORCE RLS. The application runtime is NOBYPASSRLS; cross-scope scheduler access is restricted to minimal routing indexes and re-enters the exact runtime RLS scope before content access.

Application/repository filters are defense-in-depth, not the primary tenancy boundary. New tables must be classified and covered by the Enterprise Security Closure audit before release. Optional external providers must not manufacture or rewrite scope.
