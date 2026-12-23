# Each environment's part of infra/org-policies.json, judged against what the Organization
# Policy API answers (STY-255 S1). No provider: the module reads and creates nothing.

variables {
  # What a project holding every `pre-prod` and `prod` policy answers. It says nothing of
  # run.managed.requireInvokerIam, which neither requires. Google answers the location
  # group as set (the environments' own tests) or, as here, expanded.
  required = jsondecode(file("../../org-policies.json")).pre-prod
  effective = {
    "iam.managed.disableServiceAccountKeyCreation" = "{\"spec\":{\"rules\":[{\"enforce\":true}]}}"
    "gcp.resourceLocations"                        = "{\"spec\":{\"rules\":[{\"values\":{\"allowedValues\":[\"europe-west2\",\"europe-west2-a\",\"europe-west2-b\",\"europe-west2-c\",\"europe-west2-locations\"]}}]}}"
    "run.allowedIngress"                           = "{\"spec\":{\"rules\":[{\"values\":{\"allowedValues\":[\"internal-and-cloud-load-balancing\"]}}]}}"
  }
}

run "pre_prod_requires_load_balanced_ingress_and_not_the_invoker_check" {
  command = plan

  assert {
    condition     = output.enforced == { "iam.managed.disableServiceAccountKeyCreation" = true } && output.restricted == { "gcp.resourceLocations" = true, "run.allowedIngress" = true }
    error_message = "pre-prod requires exactly no service account keys, UK locations and load-balanced ingress (STY-120 D5)."
  }
}

run "prod_requires_what_pre_prod_does" {
  command = plan

  variables {
    required = jsondecode(file("../../org-policies.json")).prod
  }

  assert {
    condition     = jsonencode(var.required) == jsonencode(jsondecode(file("../../org-policies.json")).pre-prod)
    error_message = "prod requires the same policies as pre-prod (STY-121 D3)."
  }
}

run "dev_requires_the_invoker_check_and_not_ingress" {
  command = plan

  variables {
    required = jsondecode(file("../../org-policies.json")).dev
  }

  assert {
    condition     = output.enforced == { "run.managed.requireInvokerIam" = false, "iam.managed.disableServiceAccountKeyCreation" = true } && output.restricted == { "gcp.resourceLocations" = true }
    error_message = "dev requires the invoker check, unmet by a project that never answered for it, and no ingress policy."
  }
  assert {
    condition     = jsonencode(var.required.locations) == jsonencode(jsondecode(file("../../org-policies.json")).pre-prod.locations)
    error_message = "dev holds resources to the same locations as pre-prod."
  }
}

run "ingress_open_to_all_fails" {
  command = plan

  variables {
    effective = {
      "run.allowedIngress" = "{\"spec\":{\"rules\":[{\"values\":{\"allowedValues\":[\"internal-and-cloud-load-balancing\",\"all\"]}}]}}"
    }
  }

  assert {
    condition     = output.restricted["run.allowedIngress"] == false
    error_message = "An ingress policy that also allows `all` leaves a service reachable past the load balancer."
  }
}

run "every_value_allowed_or_no_answer_fails" {
  command = plan

  variables {
    effective = {
      "run.allowedIngress" = "{\"spec\":{\"rules\":[{\"allowAll\":true}]}}"
    }
  }

  assert {
    condition     = output.restricted["run.allowedIngress"] == false && output.restricted["gcp.resourceLocations"] == false && output.enforced["iam.managed.disableServiceAccountKeyCreation"] == false
    error_message = "A policy that allows every value, or that nothing answered for, is not enforced."
  }
}

run "a_conditional_ingress_policy_fails" {
  command = plan

  variables {
    effective = {
      "run.allowedIngress" = "{\"spec\":{\"rules\":[{\"values\":{\"allowedValues\":[\"internal-and-cloud-load-balancing\"]},\"condition\":{\"expression\":\"true\"}}]}}"
    }
  }

  assert {
    condition     = output.restricted["run.allowedIngress"] == false
    error_message = "A rule that holds only under a condition does not hold."
  }
}

run "ingress_denied_outright_fails" {
  command = plan

  variables {
    effective = {
      "run.allowedIngress"    = "{\"spec\":{\"rules\":[{\"denyAll\":true}]}}"
      "gcp.resourceLocations" = "{\"spec\":{\"rules\":[{\"denyAll\":true}]}}"
    }
  }

  assert {
    condition     = output.restricted == { "gcp.resourceLocations" = true, "run.allowedIngress" = false }
    error_message = "With every ingress setting denied, Cloud Run refuses the load-balanced one these projects use."
  }
}

# Terraform drops a key `required` does not declare, which would leave its policy unjudged.
run "every_listed_policy_is_judged" {
  command = plan

  assert {
    condition = alltrue([
      for environment in values(jsondecode(file("../../org-policies.json"))) :
      length(setsubtract(keys(environment), keys(var.required))) == 0
    ])
    error_message = "infra/org-policies.json has a key this module does not judge: add it to `required` and to its outputs."
  }
}
