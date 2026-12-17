-- Optional company website URL entered in CompanyForm or Settings.
ALTER TABLE companies ADD COLUMN website TEXT NOT NULL DEFAULT '';
